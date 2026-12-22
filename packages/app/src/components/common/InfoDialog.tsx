/**
 * @file InfoDialog.tsx
 * @description 앱 안내와 선택 가능한 추가 동작을 표시하는 공통 대화상자.
 */
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Typography';
import { palette, hexToRgba } from '../../theme/colors';

interface InfoDialogProps {
  visible: boolean;
  title: string;
  message: string;
  closeLabel: string;
  onDismiss: () => void;
  action?: { label: string; onPress: () => void; disabled?: boolean };
  error?: string;
  testID?: string;
}

/** Displays guidance; the close button, backdrop and system back all dismiss it. */
export function InfoDialog({
  visible,
  title,
  message,
  closeLabel,
  onDismiss,
  action,
  error,
  testID = 'info-dialog',
}: InfoDialogProps) {
  if (!visible) return null;
  return (
    <Modal
      testID={testID}
      visible
      transparent
      animationType='fade'
      onRequestClose={onDismiss}>
      <View style={styles.overlay}>
        <Pressable
          testID={`${testID}-backdrop`}
          accessible={false}
          style={StyleSheet.absoluteFill}
          onPress={onDismiss}
        />
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole='header'>
            {title}
          </Text>
          <Text style={styles.body}>{message}</Text>
          {error && (
            <Text style={styles.body} accessibilityRole='alert'>
              {error}
            </Text>
          )}
          {action && (
            <Pressable
              accessibilityRole='button'
              style={styles.close}
              disabled={action.disabled}
              onPress={action.onPress}>
              <Text style={styles.buttonText}>{action.label}</Text>
            </Pressable>
          )}
          <Pressable
            testID={`${testID}-close`}
            accessibilityRole='button'
            style={[styles.close, action && styles.secondary]}
            onPress={onDismiss}>
            <Text style={action ? styles.secondaryText : styles.buttonText}>
              {closeLabel}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: hexToRgba(palette.deepNavy, 0.4),
  },
  card: {
    width: '100%',
    maxWidth: 360,
    padding: 24,
    borderRadius: 20,
    backgroundColor: palette.white,
    gap: 18,
  },
  title: { fontSize: 18, fontWeight: '600', color: palette.deepNavy },
  body: { fontSize: 15, lineHeight: 23, color: palette.subText },
  close: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: palette.primary,
  },
  buttonText: {
    fontSize: 20,
    fontWeight: '500',
    color: palette.white,
    letterSpacing: -0.6,
  },
  secondary: { backgroundColor: palette.gray100 },
  secondaryText: { fontSize: 16, fontWeight: '500', color: palette.deepNavy },
});
