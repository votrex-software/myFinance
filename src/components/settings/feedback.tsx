"use client";

export function FormFeedback({ state, dirty }: { state: { error: string; success?: string }; dirty: boolean }) {
  return <>
    {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    {state.success && <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-400">{state.success}</p>}
    {dirty && <p className="text-xs text-amber-700 dark:text-amber-400">You have unsaved changes.</p>}
  </>;
}
