import { defineConfig } from "wxt";

const SIGNAVIO = "*://*.signavio.com/*";

export default defineConfig({
  manifest: ({ browser }) => ({
    name: "Sigtastic",
    description: "Insert, save and change BPMN elements in Signavio with a few keys.",
    icons: {
      16: "branding/icon-16.png",
      32: "branding/icon-32.png",
      48: "branding/icon-48.png",
      96: "branding/icon-96.png",
      128: "branding/icon-128.png",
    },
    permissions: ["storage"],
    action: {
      default_icon: {
        16: "branding/action-16.png",
        32: "branding/action-32.png",
        64: "branding/action-64.png",
      },
      default_title: "Sigtastic Settings",
    },
    web_accessible_resources: [{ matches: [SIGNAVIO], resources: ["bridge.js"] }],
    ...(browser === "firefox" && {
      browser_specific_settings: {
        gecko: {
          id: "sigtastic@example.local",
          strict_min_version: "128.0",
          data_collection_permissions: { required: ["none"] },
        },
      } as object,
    }),
  }),
});
