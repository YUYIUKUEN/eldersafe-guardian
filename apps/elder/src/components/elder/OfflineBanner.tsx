"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

export function OfflineBanner() {
  const t = useTranslations("Elder");
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    function sync() {
      setOffline(!navigator.onLine);
    }
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <p
      role="alert"
      className="bg-emergency px-4 py-3 text-center text-[22px] font-bold leading-snug text-emergency-fg"
    >
      {t("offlineBanner")}
    </p>
  );
}
