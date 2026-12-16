import { useEffect, useState } from 'react';
import { Animated, Image, StyleSheet, Text } from 'react-native';

// The opening screen: the app's name, with its logo, for a moment when the app is opened.
// It then fades away and is removed, leaving the app underneath.
export function Opening({ name, logo, background, color }) {
  const [opacity] = useState(() => new Animated.Value(1));
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const fade = Animated.timing(opacity, { toValue: 0, duration: 450, delay: 1500, useNativeDriver: true });
    fade.start(({ finished }) => {
      if (finished) setGone(true);
    });
    return () => fade.stop();
  }, [opacity]);

  if (gone) return null;
  return (
    <Animated.View accessible accessibilityLabel={name} style={[StyleSheet.absoluteFill, styles.box, { backgroundColor: background, opacity }]}>
      {logo ? <Image source={logo} style={styles.logo} /> : null}
      <Text style={[styles.name, { color }]}>{name}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24 },
  logo: { width: 112, height: 112, borderRadius: 26 },
  name: { fontSize: 36, fontWeight: '700', letterSpacing: 0.3, textAlign: 'center' },
});
