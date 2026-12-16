import { Table, Text, VisuallyHidden } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  WEATHER_DETAILS_METRIC_LABEL,
  WEATHER_DETAILS_METRIC_VALUE,
  WEATHER_DETAILS_TABLE_CELL_GAP,
} from "@/config/weatherDetailsPresentation";
import {
  getWeatherMetricDefinition,
  WEATHER_CONDITIONS_COLUMNS,
  type WeatherConditionsRowDefinition,
} from "@/domain/weatherDetailsRegistry";
import {
  isWindCategory,
  type DayWeatherDetails,
} from "@/domain/weatherSummary";
import { toIntlLocale } from "@/i18n/language";
import {
  formatWeatherColumnTime,
  formatWeatherMetricValue,
} from "@/lib/formatWeatherDetails";

interface WeatherConditionsTableProps {
  details: DayWeatherDetails;
  rows: readonly WeatherConditionsRowDefinition[];
}

const TOP_ALIGNED = { verticalAlign: "top" } as const;

/**
 * Temperature, humidity, cloud cover and wind at the hours of the day's
 * lowest and highest temperature, one row each, so they read as one group.
 */
export function WeatherConditionsTable({
  details,
  rows,
}: WeatherConditionsTableProps) {
  const { i18n, t } = useTranslation();
  const locale = toIntlLocale(i18n.resolvedLanguage);

  return (
    <Table withRowBorders horizontalSpacing={0} verticalSpacing="xs" fz="sm">
      <VisuallyHidden component="caption">
        {t("home.sections.forecast.weatherDetails.conditions.caption")}
      </VisuallyHidden>
      <Table.Thead>
        <Table.Tr>
          <Table.Td />
          {WEATHER_CONDITIONS_COLUMNS.map((column) => {
            const time = formatWeatherColumnTime(
              details,
              column.timeField,
              locale,
            );

            return (
              <Table.Th
                key={column.id}
                scope="col"
                pr={WEATHER_DETAILS_TABLE_CELL_GAP}
                style={TOP_ALIGNED}
              >
                <Text fw={600} fz="sm" lh={1.2}>
                  {t(column.labelKey)}
                </Text>
                {time ? (
                  <Text {...WEATHER_DETAILS_METRIC_LABEL} mt={4}>
                    {t(
                      "home.sections.forecast.weatherDetails.conditions.columnTime",
                      { time },
                    )}
                  </Text>
                ) : null}
              </Table.Th>
            );
          })}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map((row) => (
          <Table.Tr key={row.id}>
            <Table.Th
              scope="row"
              fw={400}
              pr={WEATHER_DETAILS_TABLE_CELL_GAP}
              style={TOP_ALIGNED}
            >
              <Text {...WEATHER_DETAILS_METRIC_LABEL}>{t(row.labelKey)}</Text>
            </Table.Th>
            {WEATHER_CONDITIONS_COLUMNS.map((column) => {
              const categoryField = row.categoryFields?.[column.id];
              const category = categoryField ? details[categoryField] : null;

              return (
                <Table.Td
                  key={column.id}
                  pr={WEATHER_DETAILS_TABLE_CELL_GAP}
                  style={TOP_ALIGNED}
                >
                  <Text {...WEATHER_DETAILS_METRIC_VALUE}>
                    {formatWeatherMetricValue(
                      details,
                      getWeatherMetricDefinition(row.fields[column.id]),
                      t,
                      locale,
                    )}
                  </Text>
                  {isWindCategory(category) ? (
                    <Text c="dimmed" fz="xs" lh={1.2} mt={4}>
                      {t(
                        `home.sections.forecast.weatherDetails.windCategories.${category}`,
                      )}
                    </Text>
                  ) : null}
                </Table.Td>
              );
            })}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}
