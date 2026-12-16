import { DarkTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';

import { Opening } from '@/components/opening';
import { colors } from '@/theme';

const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: colors.page, card: colors.page, text: colors.text, border: colors.page, primary: colors.gold } };

export default function RootLayout() {
  return (
    <ThemeProvider value={theme}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.page } }} />
      <Opening name="Imali" logo={require('@/assets/images/logo-tile.png')} background={colors.page} color={colors.text} />
    </ThemeProvider>
  );
}
