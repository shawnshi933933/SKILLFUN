import { useEffect, useState } from "react";
import {
  useAccount,
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { isAddress, zeroAddress } from "viem";
import { getAddresses } from "@workspace/abi";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { ManageOperatorsPanel } from "@/pages/AdminClaims";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Loader2,
  ShieldAlert,
  UserCog,
  Users,
} from "lucide-react";

const addresses = getAddresses(16661);
const ORACLE_ADDRESS = addresses.SkillFunOracle as `0x${string}`;

const OWNABLE_ABI = [
  {
    type: "function",
    name: "owner",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "transferOwnership",
    stateMutability: "nonpayable",
    inputs: [{ name: "newOwner", type: "address" }],
    outputs: [],
  },
] as const;

const ORACLE_POINTER_ABI = [
  {
    type: "function",
    name: "skillNFT",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

type TransferTarget = "oracle" | "nft";
type PendingTransfer = {
  target: TransferTarget;
  newOwner: string;
  hash: `0x${string}`;
};
type TransactionStatus = PendingTransfer & {
  status: "pending" | "confirmed" | "failed";
};

const short = (value: string | null | undefined) =>
  value ? `${value.slice(0, 8)}…${value.slice(-6)}` : "Unavailable";

function OwnerTransferCard({
  contractLabel,
  contractAddress,
  currentOwner,
  isCurrentOwner,
  target,
  onTransfer,
  busy,
  locked,
}: {
  contractLabel: string;
  contractAddress: string | null;
  currentOwner: string | null;
  isCurrentOwner: boolean;
  target: TransferTarget;
  onTransfer: (target: TransferTarget, newOwner: string) => Promise<void>;
  busy: boolean;
  locked: boolean;
}) {
  const [newOwner, setNewOwner] = useState("");
  const validTarget =
    isAddress(newOwner) && newOwner.toLowerCase() !== zeroAddress;
  const sameOwner =
    validTarget &&
    !!currentOwner &&
    newOwner.toLowerCase() === currentOwner.toLowerCase();

  const submit = async () => {
    if (!validTarget || sameOwner) return;
    const confirmed = window.confirm(
      `Transfer ${contractLabel} ownership to ${newOwner}?\n\n` +
        "This is an immediate on-chain ownership transfer. After confirmation, " +
        `the current wallet will lose control of ${contractLabel}.`,
    );
    if (!confirmed) return;
    await onTransfer(target, newOwner);
    setNewOwner("");
  };

  return (
    <section className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-amber-500/10 p-2">
          <ShieldAlert className="h-4 w-4 text-amber-500" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{contractLabel} owner</h3>
            {isCurrentOwner ? (
              <Badge className="border border-emerald-500/30 bg-emerald-500/10 text-emerald-600">
                Connected owner
              </Badge>
            ) : (
              <Badge variant="outline">Read-only</Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Contract{" "}
            {contractAddress ? (
              <a
                href={`https://chainscan.0g.ai/address/${contractAddress}`}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-primary hover:underline"
              >
                {short(contractAddress)}
                <ExternalLink className="ml-1 inline h-3 w-3" />
              </a>
            ) : (
              <span className="font-mono">Unavailable</span>
            )}
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-border bg-background/50 px-3 py-2">
        <p className="text-xs text-muted-foreground">Current on-chain owner</p>
        <p className="mt-1 break-all font-mono text-xs">
          {currentOwner ?? "Loading…"}
        </p>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={newOwner}
          onChange={(event) => setNewOwner(event.target.value.trim())}
          placeholder="0x… new owner address"
          disabled={!isCurrentOwner || locked}
          className="min-w-0 flex-1 rounded-lg border border-amber-500/30 bg-background px-3 py-2 text-xs font-mono outline-none transition-colors placeholder:text-muted-foreground/50 focus:border-amber-500/70 disabled:cursor-not-allowed disabled:opacity-60"
          aria-label={`New ${contractLabel} owner address`}
        />
        <Button
          variant="outline"
          className="shrink-0 border-amber-500/40 text-amber-600 hover:bg-amber-500/10"
          disabled={!isCurrentOwner || !validTarget || sameOwner || locked}
          onClick={() => void submit()}
        >
          {busy ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <ArrowRight className="mr-2 h-4 w-4" />
          )}
          {busy ? "Transferring…" : "Transfer ownership"}
        </Button>
      </div>

      {newOwner && !validTarget && (
        <p className="mt-1.5 text-xs text-red-500">
          Enter a valid non-zero 0x address.
        </p>
      )}
      {sameOwner && (
        <p className="mt-1.5 text-xs text-amber-600">
          This address is already the current owner.
        </p>
      )}
      {!isCurrentOwner && (
        <p className="mt-3 text-xs text-muted-foreground">
          Connect the current on-chain owner wallet to enable this action.
        </p>
      )}
    </section>
  );
}

export default function AdminGovernance() {
  const { address, isConnected } = useAccount();
  const { toast } = useToast();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState<TransferTarget | null>(null);
  const [pendingTransfer, setPendingTransfer] =
    useState<PendingTransfer | null>(null);
  const [lastTransaction, setLastTransaction] =
    useState<TransactionStatus | null>(null);

  const {
    data: oracleOwnerRaw,
    refetch: refetchOracleOwner,
  } = useReadContract({
    address: ORACLE_ADDRESS,
    abi: OWNABLE_ABI,
    functionName: "owner",
    query: { enabled: isConnected },
  });

  const {
    data: skillNftAddressRaw,
  } = useReadContract({
    address: ORACLE_ADDRESS,
    abi: ORACLE_POINTER_ABI,
    functionName: "skillNFT",
    query: { enabled: isConnected },
  });

  const skillNftAddress =
    typeof skillNftAddressRaw === "string" &&
    skillNftAddressRaw.toLowerCase() !== zeroAddress
      ? skillNftAddressRaw
      : null;

  const {
    data: nftOwnerRaw,
    refetch: refetchNftOwner,
  } = useReadContract({
    address:
      skillNftAddress ?? zeroAddress,
    abi: OWNABLE_ABI,
    functionName: "owner",
    query: {
      enabled:
        isConnected &&
        skillNftAddress !== null,
    },
  });

  const oracleOwner =
    typeof oracleOwnerRaw === "string" ? oracleOwnerRaw : null;
  const nftOwner = typeof nftOwnerRaw === "string" ? nftOwnerRaw : null;
  const isOracleOwner =
    !!address &&
    !!oracleOwner &&
    address.toLowerCase() === oracleOwner.toLowerCase();
  const isNftOwner =
    !!address && !!nftOwner && address.toLowerCase() === nftOwner.toLowerCase();

  const {
    isSuccess: transferConfirmed,
    error: transferReceiptError,
  } = useWaitForTransactionReceipt({
    hash: pendingTransfer?.hash,
  });

  useEffect(() => {
    if (!pendingTransfer || !transferConfirmed) return;

    const finishTransfer = async () => {
      setLastTransaction({ ...pendingTransfer, status: "confirmed" });
      setPendingTransfer(null);
      setBusy(null);

      const result =
        pendingTransfer.target === "oracle"
          ? await refetchOracleOwner()
          : await refetchNftOwner();
      if (result.error) {
        toast({
          title: "Ownership transferred",
          description:
            "The transaction confirmed, but the refreshed owner could not be read. Use 0G Scan to verify it.",
        });
        return;
      }

      toast({
        title: "Ownership transferred",
        description:
          pendingTransfer.target === "oracle"
            ? "Oracle owner updated on-chain."
            : "SkillNFT contract owner updated on-chain.",
      });
    };

    void finishTransfer();
  }, [
    pendingTransfer,
    refetchNftOwner,
    refetchOracleOwner,
    toast,
    transferConfirmed,
  ]);

  useEffect(() => {
    if (!pendingTransfer || !transferReceiptError) return;
    toast({
      title: "Ownership transfer failed",
      description: transferReceiptError.message.slice(0, 220),
      variant: "destructive",
    });
    setLastTransaction({ ...pendingTransfer, status: "failed" });
    setPendingTransfer(null);
    setBusy(null);
  }, [pendingTransfer, toast, transferReceiptError]);

  const transferOwnership = async (
    target: TransferTarget,
    newOwner: string,
  ) => {
    setBusy(target);
    try {
      const contractAddress =
        target === "oracle" ? ORACLE_ADDRESS : skillNftAddress;
      if (!contractAddress) {
        throw new Error("The Oracle does not currently expose a valid SkillNFT pointer.");
      }
      const hash = await writeContractAsync({
        address: contractAddress,
        abi: OWNABLE_ABI,
        functionName: "transferOwnership",
        args: [newOwner as `0x${string}`],
      });
      setPendingTransfer({ target, newOwner, hash });
      setLastTransaction({ target, newOwner, hash, status: "pending" });
    } catch (error) {
      toast({
        title: "Ownership transfer failed",
        description:
          error instanceof Error ? error.message.slice(0, 220) : "Try again.",
        variant: "destructive",
      });
      setBusy(null);
    }
  };

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-primary/10 p-2">
            <UserCog className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="font-medium">Contract governance</h2>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              Transactions go directly from the connected wallet to 0G Mainnet.
              The server never receives or signs with your governance key.
            </p>
          </div>
        </div>
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/5 p-3 text-xs text-red-600">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Ownership transfers are immediate after confirmation. Verify the
            destination carefully; the current wallet loses control of that
            contract after transfer.
          </p>
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <OwnerTransferCard
          contractLabel="Oracle"
          contractAddress={ORACLE_ADDRESS}
          currentOwner={oracleOwner}
          isCurrentOwner={isOracleOwner}
          target="oracle"
          onTransfer={transferOwnership}
          busy={busy === "oracle"}
          locked={busy !== null}
        />
        <OwnerTransferCard
          contractLabel="SkillNFT contract"
          contractAddress={skillNftAddress}
          currentOwner={nftOwner}
          isCurrentOwner={isNftOwner}
          target="nft"
          onTransfer={transferOwnership}
          busy={busy === "nft"}
          locked={busy !== null}
        />
      </div>

      {lastTransaction && (
        <section className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium text-foreground">
              {lastTransaction.target === "oracle" ? "Oracle" : "SkillNFT"} owner
              transfer{" "}
              <span
                className={
                  lastTransaction.status === "confirmed"
                    ? "text-emerald-500"
                    : lastTransaction.status === "failed"
                      ? "text-red-500"
                      : "text-amber-500"
                }
              >
                {lastTransaction.status}
              </span>
            </p>
            <p className="mt-1 font-mono text-muted-foreground">
              New owner: {lastTransaction.newOwner}
            </p>
          </div>
          <a
            href={`https://chainscan.0g.ai/tx/${lastTransaction.hash}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-1 font-mono text-primary hover:underline"
          >
            {short(lastTransaction.hash)}
            <ExternalLink className="h-3 w-3" />
          </a>
        </section>
      )}

      {isOracleOwner ? (
        <ManageOperatorsPanel isOwner />
      ) : (
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-start gap-3">
            <Users className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">Oracle operators</h2>
                <Badge variant="outline">Read-only</Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Only the current Oracle owner can add or remove operators.
                Connect that wallet to manage the operator list.
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-border bg-muted/20 p-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          <span>
            Connected wallet:{" "}
            <span className="font-mono text-foreground">
              {address ?? "Not connected"}
            </span>
          </span>
        </div>
        <p className="mt-2">
          Oracle operators can write verified claims, but cannot transfer Oracle
          or SkillNFT ownership.
        </p>
      </section>
    </div>
  );
}