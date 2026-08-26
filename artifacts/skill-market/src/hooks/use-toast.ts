import * as React from "react"

import type {
  ToastActionElement,
  ToastProps,
} from "@/components/ui/toast"

const TOAST_LIMIT = 1
// Keep a closed toast around only long enough for its exit animation. A short
// delay also prevents dismissed toasts and their timers from retaining page
// state during a long-running session.
const TOAST_REMOVE_DELAY = 1000

type ToasterToast = ToastProps & {
  id: string
  title?: React.ReactNode
  description?: React.ReactNode
  action?: ToastActionElement
}

const actionTypes = {
  ADD_TOAST: "ADD_TOAST",
  UPDATE_TOAST: "UPDATE_TOAST",
  DISMISS_TOAST: "DISMISS_TOAST",
  REMOVE_TOAST: "REMOVE_TOAST",
} as const

let count = 0

function genId() {
  count = (count + 1) % Number.MAX_SAFE_INTEGER
  return count.toString()
}

type ActionType = typeof actionTypes

type Action =
  | {
      type: ActionType["ADD_TOAST"]
      toast: ToasterToast
    }
  | {
      type: ActionType["UPDATE_TOAST"]
      toast: Partial<ToasterToast>
    }
  | {
      type: ActionType["DISMISS_TOAST"]
      toastId?: ToasterToast["id"]
    }
  | {
      type: ActionType["REMOVE_TOAST"]
      toastId?: ToasterToast["id"]
    }

interface State {
  toasts: ToasterToast[]
}

const toastTimeouts = new Map<string, ReturnType<typeof setTimeout>>()

const clearRemoveQueue = (toastId: string) => {
  const timeout = toastTimeouts.get(toastId)
  if (timeout) {
    clearTimeout(timeout)
  }
  toastTimeouts.delete(toastId)
}

const addToRemoveQueue = (toastId: string) => {
  if (toastTimeouts.has(toastId)) {
    return
  }

  const timeout = setTimeout(() => {
    toastTimeouts.delete(toastId)
    dispatch({
      type: "REMOVE_TOAST",
      toastId: toastId,
    })
  }, TOAST_REMOVE_DELAY)

  toastTimeouts.set(toastId, timeout)
}

export const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case "ADD_TOAST":
      return {
        ...state,
        toasts: [action.toast, ...state.toasts].slice(0, TOAST_LIMIT),
      }

    case "UPDATE_TOAST":
      if (!state.toasts.some((toast) => toast.id === action.toast.id)) {
        return state
      }
      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === action.toast.id ? { ...t, ...action.toast } : t
        ),
      }

    case "DISMISS_TOAST": {
      const { toastId } = action

      if (
        state.toasts.length === 0 ||
        (toastId !== undefined && !state.toasts.some((toast) => toast.id === toastId))
      ) {
        return state
      }

      return {
        ...state,
        toasts: state.toasts.map((t) =>
          t.id === toastId || toastId === undefined
            ? {
                ...t,
                open: false,
              }
            : t
        ),
      }
    }
    case "REMOVE_TOAST":
      if (action.toastId === undefined) {
        if (state.toasts.length === 0) {
          return state
        }
        return {
          ...state,
          toasts: [],
        }
      }
      if (!state.toasts.some((toast) => toast.id === action.toastId)) {
        return state
      }
      return {
        ...state,
        toasts: state.toasts.filter((t) => t.id !== action.toastId),
      }
  }
}

const listeners = new Set<() => void>()

let memoryState: State = { toasts: [] }

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return memoryState
}

function dispatch(action: Action) {
  if (action.type === "ADD_TOAST") {
    // A toast that is replaced because of TOAST_LIMIT must not keep its delayed
    // removal timer alive after it leaves the visible state.
    memoryState.toasts.slice(TOAST_LIMIT - 1).forEach((toast) => {
      clearRemoveQueue(toast.id)
    })
  }

  if (action.type === "REMOVE_TOAST") {
    if (action.toastId === undefined) {
      memoryState.toasts.forEach((toast) => clearRemoveQueue(toast.id))
    } else {
      clearRemoveQueue(action.toastId)
    }
  }

  const nextState = reducer(memoryState, action)
  if (nextState === memoryState) {
    return
  }

  memoryState = nextState
  // Snapshot the listeners so subscribing or unsubscribing during a React
  // update cannot change the collection we are iterating.
  Array.from(listeners).forEach((listener) => listener())
}

type Toast = Omit<ToasterToast, "id">

function dismissToast(toastId?: string) {
  memoryState.toasts
    .filter((toast) => toastId === undefined || toast.id === toastId)
    .forEach((toast) => addToRemoveQueue(toast.id))

  dispatch({ type: "DISMISS_TOAST", toastId })
}

function toast({ ...props }: Toast) {
  const id = genId()

  const update = (props: ToasterToast) =>
    dispatch({
      type: "UPDATE_TOAST",
      toast: { ...props, id },
    })
  const dismiss = () => dismissToast(id)

  dispatch({
    type: "ADD_TOAST",
    toast: {
      ...props,
      id,
      open: true,
      onOpenChange: (open) => {
        if (!open) dismiss()
      },
    },
  })

  return {
    id: id,
    dismiss,
    update,
  }
}

function useToast() {
  const state = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  return {
    ...state,
    toast,
    dismiss: dismissToast,
  }
}

export { useToast, toast }
