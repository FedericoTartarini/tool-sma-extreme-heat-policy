import { Button, Stack, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { SectionCard } from "@/components/ui/SectionCard";
import { CONTENT_GAP } from "@/config/uiLayout";

/**
 * Replaces a page that failed to load or render, inside the site shell, so the
 * header and menu still work.
 */
export function PageLoadError() {
  const { t } = useTranslation();

  return (
    <SectionCard title={t("errors.page.title")}>
      <Stack align="flex-start" gap={CONTENT_GAP}>
        <Text>{t("errors.page.body")}</Text>
        <Button onClick={() => window.location.reload()}>
          {t("errors.page.reload")}
        </Button>
      </Stack>
    </SectionCard>
  );
}
