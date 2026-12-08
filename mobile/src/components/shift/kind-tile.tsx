import { View } from "react-native";

import { isRoadKind, type ShiftKind } from "@satisfy/core/domain";
import { Icon } from "@/components/ui/icon";
import { radius, useTheme } from "@/theme";

/** Site and harvest shifts are green, route shifts light blue, as on the
 *  web. */
export function KindTile({ kind, size = 44 }: { kind: ShiftKind; size?: number }) {
  const t = useTheme();
  const green = !isRoadKind(kind);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size >= 52 ? radius.xl : radius.md,
        borderCurve: "continuous",
        backgroundColor: green ? t.greenTint : t.skyTint,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={kind === "HARVEST" ? "leaf" : isRoadKind(kind) ? "truck" : "warehouse"} size={Math.round(size * 0.5)} color={green ? t.greenDeep : t.skyText} />
    </View>
  );
}
