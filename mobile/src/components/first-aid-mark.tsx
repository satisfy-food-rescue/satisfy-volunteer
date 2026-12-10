import { View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

import { FIRST_AID_LABEL } from "@satisfy/core/domain";
import { useTheme } from "@/theme";

/** The mark beside a first aider's name, drawn like the first aid sign and
 *  the website's: a thick white cross on a green square, so it never reads
 *  as a tick box. Screen readers hear "First aider". */
export function FirstAidMark({ size = 16 }: { size?: number }) {
  const t = useTheme();
  return (
    <View accessible accessibilityLabel={FIRST_AID_LABEL} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Rect width={24} height={24} rx={4} fill={t.green} />
        <Path d="M9.2 4h5.6v5.2H20v5.6h-5.2V20H9.2v-5.2H4V9.2h5.2z" fill={t.white} />
      </Svg>
    </View>
  );
}
