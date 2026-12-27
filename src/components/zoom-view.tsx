import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { motion } from '@/lib/theme';

const MAX = 5;

/** Pinch, drag and double-tap to zoom. iOS has this in ScrollView; Android's does not zoom. */
export function ZoomView({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const scale = useSharedValue(1);
  const from = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const fromX = useSharedValue(0);
  const fromY = useSharedValue(0);

  // The content never leaves a gap at the edge it is dragged away from.
  const clamp = (v: number, size: number, s: number) => {
    'worklet';
    const room = (size * (s - 1)) / 2;
    return Math.max(-room, Math.min(room, v));
  };

  const pinch = Gesture.Pinch()
    .onStart(() => {
      from.set(scale.get());
    })
    .onUpdate((e) => {
      const s = Math.max(1, Math.min(MAX, from.get() * e.scale));
      scale.set(s);
      x.set(clamp(x.get(), width, s));
      y.set(clamp(y.get(), height, s));
    });
  const pan = Gesture.Pan()
    .onStart(() => {
      fromX.set(x.get());
      fromY.set(y.get());
    })
    .onUpdate((e) => {
      x.set(clamp(fromX.get() + e.translationX, width, scale.get()));
      y.set(clamp(fromY.get() + e.translationY, height, scale.get()));
    });
  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd((e) => {
      // In on the spot that was tapped, or back to the whole receipt.
      const s = scale.get() > 1 ? 1 : 2.5;
      scale.set(withTiming(s, { duration: motion.base }));
      x.set(withTiming(clamp((width / 2 - e.x) * (s - 1), width, s), { duration: motion.base }));
      y.set(withTiming(clamp((height / 2 - e.y) * (s - 1), height, s), { duration: motion.base }));
    });

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }] }));
  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
      <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>
    </GestureDetector>
  );
}
