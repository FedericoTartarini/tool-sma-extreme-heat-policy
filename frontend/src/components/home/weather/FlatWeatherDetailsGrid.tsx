import {
  Box,
  Divider,
  Flex,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { WeatherConditionsTable } from "@/components/home/weather/WeatherConditionsTable";
import { WeatherMetricCell } from "@/components/home/weather/WeatherMetricCell";
import { CONTENT_GAP, CONTENT_PADDING } from "@/config/uiLayout";
import {
  WEATHER_DETAILS_DESKTOP_TABLE_FLEX,
  WEATHER_DETAILS_GRID_SPACING,
  WEATHER_DETAILS_METRIC_LABEL,
  WEATHER_DETAILS_TITLE,
} from "@/config/weatherDetailsPresentation";
import {
  getWeatherMetricDefinition,
  hasAnyWeatherDetail,
  isWeatherMetricAvailable,
  listAvailableWeatherConditionsRows,
  listAvailableWeatherItems,
  WEATHER_DETAILS_DAYLIGHT_ITEMS,
  WEATHER_DETAILS_SUMMARY_ITEMS,
  type WeatherDetailsItemDefinition,
} from "@/domain/weatherDetailsRegistry";
import type { DayWeatherDetails } from "@/domain/weatherSummary";
import { toIntlLocale } from "@/i18n/language";
import { formatWeatherMetricValue } from "@/lib/formatWeatherDetails";

interface FlatWeatherDetailsGridProps {
  details: DayWeatherDetails | null;
  isMobile: boolean;
  showFullCalendarDayNote?: boolean;
}

/**
 * Weather details panel: a conditions table for the hours of the lowest and
 * highest temperature, with UV, rain and daylight beside it on desktop and
 * below it on mobile.
 */
export function FlatWeatherDetailsGrid({
  details,
  isMobile,
  showFullCalendarDayNote = false,
}: FlatWeatherDetailsGridProps) {
  const { t } = useTranslation();

  return (
    <Stack gap={CONTENT_GAP}>
      <Group gap="xs" wrap="wrap" align="baseline">
        <Text {...WEATHER_DETAILS_TITLE}>
          {t("home.sections.forecast.weatherDetails.title")}
        </Text>
        {showFullCalendarDayNote ? (
          <Text {...WEATHER_DETAILS_METRIC_LABEL}>
            {t("home.sections.forecast.weatherDetails.fullCalendarDayNote")}
          </Text>
        ) : null}
      </Group>
      <Paper withBorder p={CONTENT_PADDING} bg="gray.0">
        {details && hasAnyWeatherDetail(details) ? (
          <WeatherDetailsContent details={details} isMobile={isMobile} />
        ) : (
          <Text {...WEATHER_DETAILS_METRIC_LABEL}>
            {t("home.sections.forecast.weatherDetails.unavailableForDay")}
          </Text>
        )}
      </Paper>
    </Stack>
  );
}

/** Lays out the parts of the day's details that have a value. */
function WeatherDetailsContent({
  details,
  isMobile,
}: {
  details: DayWeatherDetails;
  isMobile: boolean;
}) {
  const rows = listAvailableWeatherConditionsRows(details);
  const summaryItems = listAvailableWeatherItems(
    details,
    WEATHER_DETAILS_SUMMARY_ITEMS,
  );
  const daylightItems = listAvailableWeatherItems(
    details,
    WEATHER_DETAILS_DAYLIGHT_ITEMS,
  );
  const table =
    rows.length > 0 ? (
      <WeatherConditionsTable details={details} rows={rows} />
    ) : null;
  const daylight =
    daylightItems.length > 0 ? (
      <ItemGrid items={daylightItems} details={details} />
    ) : null;

  if (isMobile) {
    const summary =
      summaryItems.length > 0 ? (
        <ItemGrid items={summaryItems} details={details} />
      ) : null;

    return <DividedStack sections={[table, summary, daylight]} />;
  }

  const sideSections = [
    ...summaryItems.map((item) => (
      <WeatherItemCell key={item.id} item={item} details={details} />
    )),
    daylight,
  ];
  const side = sideSections.some(Boolean) ? (
    <DividedStack sections={sideSections} />
  ) : null;

  if (!table || !side) {
    return table ?? side;
  }

  return (
    <Flex align="stretch" wrap="nowrap" gap={0}>
      <Box flex={WEATHER_DETAILS_DESKTOP_TABLE_FLEX} miw={0}>
        {table}
      </Box>
      <Divider
        orientation="vertical"
        color="gray.3"
        mx={WEATHER_DETAILS_GRID_SPACING}
      />
      <Box flex={1} miw={0}>
        {side}
      </Box>
    </Flex>
  );
}

/** Stacks the sections that exist, with a divider between each pair. */
function DividedStack({ sections }: { sections: readonly ReactNode[] }) {
  const present = sections.filter(Boolean);

  return (
    <Stack gap={WEATHER_DETAILS_GRID_SPACING}>
      {present.map((section, index) => (
        <Fragment key={index}>
          {index > 0 ? <Divider color="gray.3" /> : null}
          {section}
        </Fragment>
      ))}
    </Stack>
  );
}

function ItemGrid({
  items,
  details,
}: {
  items: readonly WeatherDetailsItemDefinition[];
  details: DayWeatherDetails;
}) {
  return (
    <SimpleGrid cols={2} spacing={WEATHER_DETAILS_GRID_SPACING}>
      {items.map((item) => (
        <WeatherItemCell key={item.id} item={item} details={details} />
      ))}
    </SimpleGrid>
  );
}

function WeatherItemCell({
  item,
  details,
}: {
  item: WeatherDetailsItemDefinition;
  details: DayWeatherDetails;
}) {
  const { i18n, t } = useTranslation();
  const locale = toIntlLocale(i18n.resolvedLanguage);
  const { detail } = item;
  const detailLines =
    detail && isWeatherMetricAvailable(details, detail.field)
      ? [
          t("home.sections.forecast.weatherDetails.labelValue", {
            label: t(detail.labelKey),
            value: formatWeatherMetricValue(
              details,
              getWeatherMetricDefinition(detail.field),
              t,
              locale,
            ),
          }),
        ]
      : [];

  return (
    <WeatherMetricCell
      label={t(item.labelKey)}
      value={formatWeatherMetricValue(
        details,
        getWeatherMetricDefinition(item.field),
        t,
        locale,
      )}
      details={detailLines}
    />
  );
}
