"use client";

import { useLocale, useTranslations } from "next-intl";
import type { AppLocale } from "@eldersafe/shared";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export function LanguageSwitcher() {
  const t = useTranslations("Common");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <label className="flex min-w-0 max-w-full items-center gap-2 text-sm text-slate-700">
      <span className="whitespace-nowrap font-medium">{t("language")}</span>
      <select
        className="min-h-10 max-w-[11rem] rounded-lg border border-slate-300 bg-white px-3 py-2"
        value={locale}
        onChange={(event) =>
          router.replace(pathname, { locale: event.target.value as AppLocale })
        }
        aria-label={t("language")}
      >
        {routing.locales.map((item) => (
          <option key={item} value={item}>
            {item === "zh-HK" ? t("chineseHKShort") : t("english")}
          </option>
        ))}
      </select>
    </label>
  );
}
