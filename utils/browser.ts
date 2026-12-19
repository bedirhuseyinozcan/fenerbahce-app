import * as WebBrowser from "expo-web-browser";
import { Linking, Platform } from "react-native";

export async function openInAppUrl(url: string): Promise<void> {
  const trimmed = String(url || "").trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) return;

  if (Platform.OS === "web") {
    try {
      await Linking.openURL(trimmed);
    } catch {}
    return;
  }

  try {
    await WebBrowser.openBrowserAsync(trimmed, {
      toolbarColor: "#072146",
      controlsColor: "#FFED00",
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    });
  } catch {
    try {
      await Linking.openURL(trimmed);
    } catch {}
  }
}
