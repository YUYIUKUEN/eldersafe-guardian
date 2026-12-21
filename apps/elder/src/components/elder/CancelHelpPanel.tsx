"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";

type CancelHelpPanelProps = {
  busy: boolean;
  onCancel: () => void | Promise<void>;
};

/**
 * Two-step cancel so elders do not cancel a request by accident.
 * Used for pending requests and accepted requests that are not yet finished.
 */
export function CancelHelpPanel({ busy, onCancel }: CancelHelpPanelProps) {
  const t = useTranslations("HelpRecords");
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <section className="flex flex-col gap-3">
        <BigText className="text-center" tone="muted">
          {t("cancelHint")}
        </BigText>
        <BigButton
          variant="emergencySoft"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          {t("cancelRequest")}
        </BigButton>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3" aria-live="polite">
      <BigText className="text-center" tone="emergency">
        {t("cancelConfirmTitle")}
      </BigText>
      <BigText className="text-center" tone="muted">
        {t("cancelConfirmBody")}
      </BigText>
      <BigButton
        variant="emergency"
        disabled={busy}
        onClick={() => void onCancel()}
      >
        {busy ? t("cancelling") : t("cancelConfirmYes")}
      </BigButton>
      <BigButton
        variant="neutral"
        disabled={busy}
        onClick={() => setConfirming(false)}
      >
        {t("cancelConfirmNo")}
      </BigButton>
    </section>
  );
}
