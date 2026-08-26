import { createWalletClient, createPublicClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  ZEROG_MAINNET,
  SkillFunOracle_ABI,
  SkillNFT_ABI,
  getAddresses,
} from "@workspace/abi";

const CHAIN_ID = 16661;
const STORAGE_SIGNER_ENV = "STORAGE_UPLOADER_PRIVATE_KEY";
const ADMIN_SIGNER_ENV = "ADMIN_PRIVATE_KEY";

function normalizePrivateKey(raw: string | undefined, envName: string): `0x${string}` {
  if (!raw) throw new Error(`${envName} env var is not set`);
  const hex = raw.startsWith("0x") ? raw : `0x${raw}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) throw new Error(`${envName} is not a valid 32-byte hex string`);
  return hex as `0x${string}`;
}

/**
 * Storage uploads use a dedicated signer. DEPLOYER_PRIVATE_KEY remains a
 * temporary migration fallback so the existing uploader keeps working while
 * STORAGE_UPLOADER_PRIVATE_KEY is provisioned in every environment.
 *
 * This fallback is intentionally unavailable to any management transaction.
 */
export function getStorageUploaderPrivateKey(): `0x${string}` {
  const dedicated = process.env[STORAGE_SIGNER_ENV];
  if (dedicated) return normalizePrivateKey(dedicated, STORAGE_SIGNER_ENV);

  const legacy = process.env.DEPLOYER_PRIVATE_KEY;
  if (legacy) return normalizePrivateKey(legacy, "DEPLOYER_PRIVATE_KEY");

  throw new Error(
    `${STORAGE_SIGNER_ENV} env var is not set (and the legacy DEPLOYER_PRIVATE_KEY fallback is unavailable)`,
  );
}

export function getStorageUploaderSignerSource(): typeof STORAGE_SIGNER_ENV | "DEPLOYER_PRIVATE_KEY" | null {
  if (process.env[STORAGE_SIGNER_ENV]) return STORAGE_SIGNER_ENV;
  if (process.env.DEPLOYER_PRIVATE_KEY) return "DEPLOYER_PRIVATE_KEY";
  return null;
}

export function getStorageUploaderAccount() {
  return privateKeyToAccount(getStorageUploaderPrivateKey());
}

export interface StorageUploaderStatus {
  configured: boolean;
  address: string | null;
  source: "STORAGE_UPLOADER_PRIVATE_KEY" | "DEPLOYER_PRIVATE_KEY" | null;
  usesLegacyFallback: boolean;
  uploadOnly: boolean | null;
  detail: string;
  profileSwitchingAvailable: false;
}

/**
 * Produce a safe operational summary for the Admin console. This deliberately
 * exposes only the public account address and configuration state; secrets
 * never leave the process. Profile switching remains disabled until named
 * profiles have an explicit, persistent server-side configuration.
 */
export async function getStorageUploaderStatus(): Promise<StorageUploaderStatus> {
  const source = getStorageUploaderSignerSource();
  if (!source) {
    return {
      configured: false,
      address: null,
      source: null,
      usesLegacyFallback: false,
      uploadOnly: null,
      detail: "No Storage uploader signer is configured.",
      profileSwitchingAvailable: false,
    };
  }

  try {
    const account = getStorageUploaderAccount();
    try {
      await assertStorageUploaderIsUploadOnly();
      return {
        configured: true,
        address: account.address,
        source,
        usesLegacyFallback: source === "DEPLOYER_PRIVATE_KEY",
        uploadOnly: true,
        detail: source === "DEPLOYER_PRIVATE_KEY"
          ? "Legacy deployer fallback is active. Configure a dedicated Storage uploader signer."
          : "Dedicated Storage uploader signer is configured and has no management role.",
        profileSwitchingAvailable: false,
      };
    } catch (error) {
      return {
        configured: true,
        address: account.address,
        source,
        usesLegacyFallback: source === "DEPLOYER_PRIVATE_KEY",
        uploadOnly: false,
        detail: error instanceof Error && error.message.includes("management privilege")
          ? "Uploader has a management privilege and must not be used for Storage uploads."
          : "Could not validate the uploader role. Check the RPC connection and try again.",
        profileSwitchingAvailable: false,
      };
    }
  } catch {
    return {
      configured: false,
      address: null,
      source,
      usesLegacyFallback: source === "DEPLOYER_PRIVATE_KEY",
      uploadOnly: null,
      detail: "Storage uploader configuration is invalid.",
      profileSwitchingAvailable: false,
    };
  }
}

/**
 * Administrative contract writes require an explicitly configured signer.
 * Never fall back to the Storage uploader: that wallet is intentionally
 * low-privilege and should only pay 0G Storage Flow fees.
 */
export function getAdminPrivateKey(): `0x${string}` {
  const raw = process.env[ADMIN_SIGNER_ENV];
  if (!raw) {
    throw new Error(
      `${ADMIN_SIGNER_ENV} env var is not set. Server-side contract writes are disabled; use the governance wallet in the admin UI or configure a dedicated owner/operator signer.`,
    );
  }
  return normalizePrivateKey(raw, ADMIN_SIGNER_ENV);
}

export function isAdminSignerConfigured(): boolean {
  return Boolean(process.env[ADMIN_SIGNER_ENV]);
}

export function getAdminAccount() {
  return privateKeyToAccount(getAdminPrivateKey());
}

export function getAdminWalletClient() {
  const account = getAdminAccount();
  return createWalletClient({
    account,
    chain: ZEROG_MAINNET,
    transport: http(process.env.ZEROG_RPC_URL ?? "https://evmrpc.0g.ai"),
  });
}

export function getPublicClient() {
  return createPublicClient({
    chain: ZEROG_MAINNET,
    transport: http(process.env.ZEROG_RPC_URL ?? "https://evmrpc.0g.ai"),
  });
}

/**
 * Refuse to use a governance-capable wallet for Storage uploads. This protects
 * against accidentally wiring an NFT/Oracle owner or Oracle operator into the
 * lower-privilege upload role.
 */
export async function assertStorageUploaderIsUploadOnly(): Promise<void> {
  const account = getStorageUploaderAccount();
  const addresses = getAddresses(CHAIN_ID);
  const client = getPublicClient();
  const [nftOwner, oracleOwner, isOracleOperator] = await Promise.all([
    client.readContract({
      address: addresses.SkillNFT as `0x${string}`,
      abi: SkillNFT_ABI,
      functionName: "owner",
    }),
    client.readContract({
      address: addresses.SkillFunOracle as `0x${string}`,
      abi: SkillFunOracle_ABI,
      functionName: "owner",
    }),
    client.readContract({
      address: addresses.SkillFunOracle as `0x${string}`,
      abi: SkillFunOracle_ABI,
      functionName: "operators",
      args: [account.address],
    }),
  ]);

  const signer = account.address.toLowerCase();
  const privilegedRoles = [
    String(nftOwner).toLowerCase() === signer ? "SkillNFT owner" : null,
    String(oracleOwner).toLowerCase() === signer ? "Oracle owner" : null,
    Boolean(isOracleOperator) ? "Oracle operator" : null,
  ].filter((role): role is string => role !== null);

  if (privilegedRoles.length > 0) {
    throw new Error(
      `Storage uploader ${account.address} has management privilege (${privilegedRoles.join(", ")}). Configure a dedicated low-privilege Storage signer.`,
    );
  }
}
