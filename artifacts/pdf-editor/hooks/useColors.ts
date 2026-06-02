import { useColorScheme } from "react-native";

import colors from "@/constants/colors";

type Palette = typeof colors.light;
type ColorsShape = { light: Palette; dark?: Palette; radius: number };

export function useColors() {
  const scheme = useColorScheme();
  const c = colors as unknown as ColorsShape;
  const palette = scheme === "dark" && c.dark ? c.dark : c.light;
  return { ...palette, radius: c.radius };
}
