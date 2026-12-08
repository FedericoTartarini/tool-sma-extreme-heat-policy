import {
  Box,
  Combobox,
  Group,
  InputBase,
  Loader,
  Text,
  useCombobox,
} from "@mantine/core";
import { IconBookmarkFilled } from "@tabler/icons-react";
import { type KeyboardEvent, type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { CONTENT_GAP } from "@/config/uiLayout";
import type { LocationSuggestion } from "@/domain/location";

export const FILTER_FIELD_LABEL_WIDTH = 72;
const LOCATION_INPUT_CHEVRON_SECTION_WIDTH = 32;
const LOCATION_SUGGESTION_BOOKMARK_ICON_SIZE = 16;

export interface LocationSuggestFieldProps {
  value: string;
  suggestions: readonly LocationSuggestion[];
  isLoading?: boolean;
  disabled?: boolean;
  /** When true, the input shows a committed location label. */
  isCommitted?: boolean;
  /** True when the listed suggestions were fetched for the text now in the input. */
  areSuggestionsCurrent?: boolean;
  /** Open when suggestions become available (Home suggest flow). */
  autoOpenWhenSuggestionsReady?: boolean;
  labelWidth?: number;
  /** Icons rendered beside the combobox (for example saved-location actions on Home). */
  locationFieldActions?: ReactNode;
  isSuggestionSaved?: (suggestion: LocationSuggestion) => boolean;
  onChange: (value: string) => void;
  onOptionSubmit: (suggestionId: string) => void;
  /** Enter with no highlighted option: pick the top match for the typed text. */
  onSearchSubmit?: () => void;
}

/**
 * Shared location search field used by Home filters and the Dashboard add-card modal.
 */
export function LocationSuggestField({
  value,
  suggestions,
  isLoading = false,
  disabled = false,
  isCommitted = false,
  areSuggestionsCurrent = false,
  autoOpenWhenSuggestionsReady = false,
  labelWidth = FILTER_FIELD_LABEL_WIDTH,
  locationFieldActions,
  isSuggestionSaved,
  onChange,
  onOptionSubmit,
  onSearchSubmit,
}: LocationSuggestFieldProps) {
  const { t } = useTranslation();
  const locationCombobox = useCombobox();
  // Focusing a committed location hides its label so the user can type a new
  // search straight away; blurring without typing shows the label again.
  const [isLabelHidden, setIsLabelHidden] = useState(false);
  // Set when the user leaves the field without picking a suggestion.
  const [hasLeftUnpicked, setHasLeftUnpicked] = useState(false);
  const shouldShowNotPicked = hasLeftUnpicked && !isCommitted;
  const isShowingHiddenLabel = isLabelHidden && isCommitted;
  const shouldRenderLocationDropdown = suggestions.length > 0;
  const locationRightSection = isLoading ? (
    <Loader size={16} />
  ) : (
    <Combobox.Chevron size="md" />
  );
  const locationOptions = suggestions.map((suggestion) => {
    const isSavedSuggestion = isSuggestionSaved?.(suggestion) ?? false;

    return (
      <Combobox.Option value={suggestion.id} key={suggestion.id}>
        <Group justify="space-between" wrap="nowrap" gap="xs">
          <Text span fz="md" lineClamp={1} flex={1} miw={0}>
            {suggestion.displayLabel}
          </Text>
          {isSavedSuggestion ? (
            <Box
              component="span"
              role="img"
              c="brand"
              aria-label={t("home.savedLocations.suggestionSaved")}
            >
              <IconBookmarkFilled
                size={LOCATION_SUGGESTION_BOOKMARK_ICON_SIZE}
              />
            </Box>
          ) : null}
        </Group>
      </Combobox.Option>
    );
  });

  useEffect(() => {
    if (autoOpenWhenSuggestionsReady && shouldRenderLocationDropdown) {
      locationCombobox.openDropdown();
    }
  }, [
    autoOpenWhenSuggestionsReady,
    locationCombobox,
    shouldRenderLocationDropdown,
  ]);

  // Highlights the top suggestion once it matches the typed text, so Enter
  // picks it. The frame wait lets the dropdown mount its options first.
  // The store object is new on every render, but selectFirstOption is stable,
  // so re-renders do not undo the user's arrow-key choice.
  const isLocationDropdownOpened = locationCombobox.dropdownOpened;
  const { selectFirstOption } = locationCombobox;
  useEffect(() => {
    if (
      !isLocationDropdownOpened ||
      !areSuggestionsCurrent ||
      suggestions.length === 0
    ) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => selectFirstOption());
    return () => window.cancelAnimationFrame(frameId);
  }, [
    areSuggestionsCurrent,
    isLocationDropdownOpened,
    selectFirstOption,
    suggestions,
  ]);

  const closeLocationDropdown = () => {
    locationCombobox.closeDropdown();
    locationCombobox.resetSelectedOption();
  };

  const openLocationDropdownIfAny = () => {
    if (shouldRenderLocationDropdown) {
      locationCombobox.openDropdown();
    }
  };

  const handleLocationInputFocus = () => {
    setIsLabelHidden(isCommitted);
    openLocationDropdownIfAny();
  };

  const handleLocationInputChange = (nextValue: string) => {
    setIsLabelHidden(false);
    setHasLeftUnpicked(false);
    // The highlight belonged to suggestions for the previous text.
    locationCombobox.resetSelectedOption();
    onChange(nextValue);
    locationCombobox.openDropdown();
  };

  const handleLocationInputBlur = () => {
    setIsLabelHidden(false);
    setHasLeftUnpicked(!isCommitted);
    closeLocationDropdown();
  };

  const handleLocationInputKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
  ) => {
    // keyCode 229 is the Enter that confirms an IME candidate (Safari reports
    // it after compositionend, so isComposing alone misses it).
    if (
      event.key !== "Enter" ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      return;
    }

    const hasHighlightedOption =
      locationCombobox.dropdownOpened &&
      locationCombobox.getSelectedOptionIndex() !== -1;

    if (hasHighlightedOption) {
      // Mantine clicks the highlighted option only when `code` is "Enter".
      // Phone keyboards often send an empty code, so click it ourselves then.
      const { code } = event.nativeEvent;
      if (code !== "Enter" && code !== "NumpadEnter") {
        event.preventDefault();
        locationCombobox.clickSelectedOption();
      }
      return;
    }

    // Nothing highlighted yet: pick the top match for the typed text,
    // waiting for suggestions if needed.
    if (!isCommitted && onSearchSubmit) {
      event.preventDefault();
      onSearchSubmit();
    }
  };

  return (
    <Group wrap="nowrap" align="center" gap={CONTENT_GAP}>
      <Text fw={600} w={labelWidth} ta="right">
        {t("home.sections.filters.locationLabel")}:
      </Text>
      <Group wrap="nowrap" align="center" gap="xs" flex={1} miw={0}>
        <Box flex={1} miw={0}>
          <Combobox
            store={locationCombobox}
            onOptionSubmit={(optionValue) => {
              onOptionSubmit(optionValue);
              closeLocationDropdown();
            }}
            size="md"
          >
            <Combobox.Target targetType="input">
              <InputBase
                __staticSelector="Select"
                aria-label={t("home.sections.filters.locationLabel")}
                size="md"
                placeholder={
                  isShowingHiddenLabel
                    ? value
                    : t("home.sections.filters.locationPlaceholder")
                }
                value={isShowingHiddenLabel ? "" : value}
                error={
                  shouldShowNotPicked
                    ? t("home.sections.filters.locationNotPicked")
                    : undefined
                }
                onChange={(event) =>
                  handleLocationInputChange(event.currentTarget.value)
                }
                onFocus={handleLocationInputFocus}
                onBlur={handleLocationInputBlur}
                onKeyDown={handleLocationInputKeyDown}
                onClick={openLocationDropdownIfAny}
                rightSection={locationRightSection}
                rightSectionWidth={LOCATION_INPUT_CHEVRON_SECTION_WIDTH}
                rightSectionPointerEvents="none"
                autoComplete="off"
                disabled={disabled}
              />
            </Combobox.Target>

            {shouldRenderLocationDropdown ? (
              <Combobox.Dropdown>
                <Combobox.Options>{locationOptions}</Combobox.Options>
              </Combobox.Dropdown>
            ) : null}
          </Combobox>
        </Box>
        {locationFieldActions}
      </Group>
    </Group>
  );
}
