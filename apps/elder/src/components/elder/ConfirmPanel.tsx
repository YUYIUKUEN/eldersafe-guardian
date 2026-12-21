"use client";

import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";

type ConfirmPanelProps = {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  confirmVariant?: "emergency" | "assist" | "emergencySoft";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** Two-step confirmation for actions that are hard to undo. */
export function ConfirmPanel({
  title,
  body,
  confirmLabel,
  cancelLabel,
  confirmVariant = "emergencySoft",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmPanelProps) {
  return (
    <section className="flex flex-col gap-4 rounded-3xl border-4 border-emergency bg-emergency-soft px-4 py-5">
      <BigText as="h2" size="title" tone="emergency" className="text-center">
        {title}
      </BigText>
      <BigText className="text-center">{body}</BigText>
      <BigButton
        variant={confirmVariant}
        disabled={busy}
        onClick={onConfirm}
      >
        {confirmLabel}
      </BigButton>
      <BigButton variant="neutral" disabled={busy} onClick={onCancel}>
        {cancelLabel}
      </BigButton>
    </section>
  );
}
