import type { RPCSchema } from "electrobun/bun";

export type SetupViewRPCType = {
  /** Functions that execute in the main bun process, called from the browser */
  bun: RPCSchema<{
    requests: {
      /** Submit the Gemini API key and optional advanced settings */
      submitApiKey: {
        params: {
          key: string;
          hostUrl?: string;
          supabaseAnonKey?: string;
        };
        response: { success: boolean; error?: string };
      };
      /** Skip setup (if the user wants to configure later) */
      skipSetup: {
        params: {};
        response: { success: boolean };
      };
    };
    messages: {};
  }>;
  /** Functions that execute in the browser context, called from bun */
  webview: RPCSchema<{
    requests: {};
    messages: {
      /** Push a setup progress update to the UI */
      setupProgress: {
        step: string;
        label: string;
        status: "pending" | "running" | "success" | "error";
        detail?: string;
      };
      /** Signal that dependency setup is done and key input should be shown */
      showKeyInput: {};
      /** Signal that everything is complete and the window will close */
      setupComplete: {};
      /** Signal a fatal error */
      setupError: { message: string };
    };
  }>;
};
