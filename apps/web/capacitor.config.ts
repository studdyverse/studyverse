import type { CapacitorConfig } from "@capacitor/cli";

// The native shells load the live website, so every web deploy updates iOS and
// Android immediately. When CAPACITOR_SERVER_URL is empty (local builds) the app
// falls back to the bundled offline page in capacitor-www.
const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: "app.studyverse.mobile",
  appName: "Studyverse",
  webDir: "capacitor-www",
  backgroundColor: "#2C1E1A",
  ...(serverUrl
    ? {
        server: {
          url: serverUrl,
          cleartext: serverUrl.startsWith("http://"),
          errorPath: "index.html",
        },
      }
    : {}),
  ios: { contentInset: "never", backgroundColor: "#2C1E1A" },
  android: { backgroundColor: "#2C1E1A", allowMixedContent: false },
  plugins: {
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
    LocalNotifications: { smallIcon: "ic_stat_icon", iconColor: "#D99B52" },
  },
};

export default config;
