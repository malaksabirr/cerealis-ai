import { useId } from 'react';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, Stop } from 'react-native-svg';

/** Logo CEREALIS AI (épi doré et feuilles émeraude), porté de frontend/src/components/ui/Brand.tsx. */
export function LogoMark({ size = 40 }: { size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <Svg viewBox="0 0 64 64" width={size} height={size} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={`g${id}`} x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#178B51" />
          <Stop offset="1" stopColor="#39E879" />
        </LinearGradient>
        <LinearGradient id={`w${id}`} x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor="#B98A22" />
          <Stop offset="1" stopColor="#F3D27A" />
        </LinearGradient>
      </Defs>
      <Path d="M30 56c0-12 1-26 3-40" stroke={`url(#w${id})`} strokeWidth={2.6} fill="none" strokeLinecap="round" />
      <G fill={`url(#w${id})`}>
        <Ellipse cx="27.5" cy="23" rx="3.4" ry="6.6" transform="rotate(-28 27.5 23)" />
        <Ellipse cx="37.5" cy="21" rx="3.4" ry="6.6" transform="rotate(28 37.5 21)" />
        <Ellipse cx="27" cy="33" rx="3.4" ry="6.6" transform="rotate(-28 27 33)" />
        <Ellipse cx="36.5" cy="31" rx="3.4" ry="6.6" transform="rotate(28 36.5 31)" />
        <Ellipse cx="33.5" cy="12" rx="3" ry="6" transform="rotate(8 33.5 12)" />
      </G>
      <Path d="M30 50c-8-2-14-8-15-17 8 1 14 6 15 17z" fill={`url(#g${id})`} />
      <Path d="M31 46c7-1 13-6 15-14-8 0-13 5-15 14z" fill={`url(#g${id})`} opacity={0.85} />
    </Svg>
  );
}
