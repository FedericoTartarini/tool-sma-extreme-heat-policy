import { Group, Select } from "@mantine/core";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { COMPACT_GAP } from "@/config/uiLayout";
import { toIntlLocale } from "@/i18n/language";
import { formatMinutesOfDay } from "@/lib/scheduleFormat";

const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

// The narrowest box that still shows "12:00 pm" in full. When the row is too
// narrow for two such boxes, as on a 360 px wide phone, the end time wraps
// below the start time instead of being cut off.
const TIME_SELECT_MIN_WIDTH = 124;

interface DashboardTimeRangeFieldsProps {
  startMinutes: number | null;
  endMinutes: number | null;
  onStartMinutesChange: (minutes: number | null) => void;
  onEndMinutesChange: (minutes: number | null) => void;
  disabled?: boolean;
}

export function DashboardTimeRangeFields({
  startMinutes,
  endMinutes,
  onStartMinutesChange,
  onEndMinutesChange,
  disabled = false,
}: DashboardTimeRangeFieldsProps) {
  const { t, i18n } = useTranslation();
  const locale = toIntlLocale(i18n.resolvedLanguage);

  const startTimeOptions = useMemo(
    () =>
      Array.from({ length: 24 }, (_, hour) => ({
        value: String(hour * MINUTES_PER_HOUR),
        label: formatMinutesOfDay(hour * MINUTES_PER_HOUR, locale),
      })),
    [locale],
  );
  // End times at or before the start are shown but disabled, because overnight
  // windows are not supported.
  const endTimeOptions = useMemo(
    () =>
      [
        ...startTimeOptions.slice(1),
        {
          value: String(MINUTES_PER_DAY),
          label: t("dashboard.addLocation.midnight"),
        },
      ].map((option) => ({
        ...option,
        disabled: startMinutes !== null && Number(option.value) <= startMinutes,
      })),
    [startMinutes, startTimeOptions, t],
  );

  return (
    <Group flex={1} wrap="wrap" gap={COMPACT_GAP}>
      <Select
        flex={1}
        aria-label={t("dashboard.addLocation.startTime")}
        placeholder={t("dashboard.addLocation.startTime")}
        size="md"
        miw={TIME_SELECT_MIN_WIDTH}
        data={startTimeOptions}
        value={startMinutes === null ? null : String(startMinutes)}
        onChange={(value) =>
          onStartMinutesChange(value === null ? null : Number(value))
        }
        disabled={disabled}
      />
      <Select
        flex={1}
        aria-label={t("dashboard.addLocation.endTime")}
        placeholder={t("dashboard.addLocation.endTime")}
        size="md"
        miw={TIME_SELECT_MIN_WIDTH}
        data={endTimeOptions}
        value={endMinutes === null ? null : String(endMinutes)}
        onChange={(value) =>
          onEndMinutesChange(value === null ? null : Number(value))
        }
        disabled={disabled}
      />
    </Group>
  );
}
