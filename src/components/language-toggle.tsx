import * as React from "react";
import { Globe, Check } from "lucide-react";
import { useTranslation } from "react-i18next";

import i18n, { SUPPORTED_LANGS, type SupportedLanguage } from "@/i18n";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";

const LanguageToggle = () => {
  const { t } = useTranslation();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  const current = ((mounted ? i18n.language : "en") || "en").startsWith("am") ? "am" : "en";

  const setLanguage = async (lng: SupportedLanguage) => {
    await i18n.changeLanguage(lng);
  };

  const labelFor = (lng: SupportedLanguage) => (lng === "am" ? t("common.amharic") : t("common.english"));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="icon" aria-label={t("common.language")} title={t("common.language")}>
          <Globe />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {SUPPORTED_LANGS.map((lng) => {
          const active = lng === current;
          return (
            <DropdownMenuItem key={lng} onClick={() => void setLanguage(lng)} className="flex items-center justify-between gap-3">
              <span>{labelFor(lng)}</span>
              {active ? <Check className="h-4 w-4 opacity-70" /> : <span className="h-4 w-4" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default LanguageToggle;

