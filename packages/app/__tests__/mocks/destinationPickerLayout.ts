/**
 * @file destinationPickerLayout.ts
 * @description Waits for the virtualized country list and drives viewport changes in the Jest renderer.
 */
import { fireEvent, screen } from '@testing-library/react-native';

/** No synthetic layout pass is required for the visible rows to appear. */
export async function layoutDestinationCountries() {
  return screen.findByTestId('destination-countries');
}

/** Scrolls the native list viewport when the requested row is outside its initial render window. */
export async function revealDestinationCountry(country: string) {
  const rowId = `destination-country-${country || 'popular'}`;
  if (screen.queryByTestId(rowId)) return screen.getByTestId(rowId);
  const list = screen.getByTestId('destination-countries');
  const index = list.props.data.findIndex(
    (item: { countryName: string }) => item.countryName === country,
  );
  expect(index).toBeGreaterThanOrEqual(0);
  const frame = list.props.getItemLayout(list.props.data, index);
  const last = list.props.getItemLayout(
    list.props.data,
    list.props.data.length - 1,
  );
  await fireEvent(list, 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 150, height: 290 } },
  });
  await fireEvent(
    list,
    'contentSizeChange',
    150,
    last.offset + last.length + 50,
  );
  await fireEvent.scroll(list, {
    timeStamp: Date.now(),
    nativeEvent: {
      contentOffset: { x: 0, y: frame.offset },
      contentSize: { width: 150, height: last.offset + last.length + 50 },
      layoutMeasurement: { width: 150, height: 290 },
    },
  });
  return screen.findByTestId(rowId);
}
