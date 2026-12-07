import { View } from "react-native";

import { FIRST_AID_LABEL } from "@satisfy/core/domain";
import { Icon } from "@/components/ui/icon";
import { useTheme } from "@/theme";

/** The "+" beside a first aider's name: a white cross on green, as on the
 *  website. Screen readers hear "First aider". */
export function FirstAidMark({ size = 16 }: { size?: number }) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={FIRST_AID_LABEL}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.green, alignItems: "center", justifyContent: "center" }}
    >
      <Icon name="plus" size={Math.round(size * 0.7)} color={t.white} />
    </View>
  );
}
