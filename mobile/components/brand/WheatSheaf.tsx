import { useId } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

/** Gerbe de blé dorée avec halo, portée de frontend/src/components/ui/Brand.tsx. */
export function WheatSheaf({ size = 96 }: { size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const gold = `url(#gold${id})`;

  const ear = (dx: number, rot: number, scale: number) => (
    <G key={`${dx}-${rot}`} transform={`translate(${dx} 0) rotate(${rot} 60 112) scale(${scale})`} fill={gold}>
      <Path d="M60 112 C60 90 60 64 61 30" stroke={gold} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      {[0, 1, 2, 3, 4].map((i) => (
        <G key={i}>
          <Ellipse cx={55} cy={40 + i * 11} rx="4.2" ry="8.2" transform={`rotate(-30 55 ${40 + i * 11})`} />
          <Ellipse cx={66.5} cy={37 + i * 11} rx="4.2" ry="8.2" transform={`rotate(30 66.5 ${37 + i * 11})`} />
        </G>
      ))}
      <Ellipse cx="61.5" cy="27" rx="3.6" ry="7.4" transform="rotate(6 61.5 27)" />
      <Path d="M58 28 L52 8 M64 26 L70 7 M55 40 L44 24 M67 36 L78 21" stroke="#F3D27A" strokeWidth={0.9} opacity={0.7} />
    </G>
  );

  return (
    <Svg viewBox="0 0 120 130" width={size} height={size * 1.08} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={`gold${id}`} x1="0" y1="1" x2="0.3" y2="0">
          <Stop offset="0" stopColor="#9C6F14" />
          <Stop offset="0.55" stopColor="#E9BC4D" />
          <Stop offset="1" stopColor="#FBE3A0" />
        </LinearGradient>
        <RadialGradient id={`halo${id}`} cx="0.5" cy="0.45" r="0.55">
          <Stop offset="0" stopColor="#E9BC4D" stopOpacity={0.28} />
          <Stop offset="1" stopColor="#E9BC4D" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx="60" cy="58" r="56" fill={`url(#halo${id})`} />
      {ear(-18, -16, 0.95)}
      {ear(18, 16, 0.95)}
      {ear(0, 0, 1)}
      <Path d="M48 116 Q60 108 72 116" stroke="#B98A22" strokeWidth={3} fill="none" strokeLinecap="round" />
    </Svg>
  );
}
