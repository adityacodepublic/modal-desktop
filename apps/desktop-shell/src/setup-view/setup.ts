import { Electroview } from "electrobun/view";
import { type SetupViewRPCType } from "../shared/setup-rpc-types";

// ─── DOM References ───
const stepElements = {
  bun: document.getElementById("step-bun")!,
  opencode: document.getElementById("step-opencode")!,
  openchamber: document.getElementById("step-openchamber")!,
  packages: document.getElementById("step-packages")!,
  agents: document.getElementById("step-agents")!,
};

const keySection = document.getElementById("key-section")!;
const apiKeyInput = document.getElementById("api-key-input") as HTMLInputElement;
const btnSave = document.getElementById("btn-save") as HTMLButtonElement;
const toggleVisibility = document.getElementById("toggle-visibility")!;
const keyError = document.getElementById("key-error")!;
const errorBanner = document.getElementById("error-banner")!;
const errorMessage = document.getElementById("error-message")!;
const completeSection = document.getElementById("complete-section")!;
const setupSteps = document.getElementById("setup-steps")!;

// ─── RPC Setup ───
const rpc = Electroview.defineRPC<SetupViewRPCType>({
  handlers: {
    requests: {},
    messages: {
      setupProgress: (data) => {
        updateStep(data.step, data.label, data.status, data.detail);
      },
      showKeyInput: () => {
        keySection.classList.remove("hidden");
        apiKeyInput.focus();
      },
      setupComplete: () => {
        keySection.classList.add("hidden");
        setupSteps.classList.add("hidden");
        errorBanner.classList.add("hidden");
        completeSection.classList.remove("hidden");
      },
      setupError: ({ message }) => {
        showError(message);
      },
    },
  },
});

const electroview = new Electroview({ rpc });

// ─── Step Mapping ───
const stepMapping: Record<string, HTMLElement | undefined> = {
  "check-bun": stepElements.bun,
  "install-bun": stepElements.bun,
  "check-opencode": stepElements.opencode,
  "check-openchamber": stepElements.openchamber,
  "install-packages": stepElements.packages,
  "configure-agents": stepElements.agents,
};

function updateStep(
  step: string,
  label: string,
  status: "pending" | "running" | "success" | "error",
  detail?: string
) {
  const el = stepMapping[step];
  if (!el) return;

  el.setAttribute("data-status", status);

  const labelEl = el.querySelector(".step-label");
  if (labelEl) labelEl.textContent = label;

  const detailEl = el.querySelector(".step-detail");
  if (detailEl) detailEl.textContent = detail || "";
}

function showError(message: string) {
  errorBanner.classList.remove("hidden");
  errorMessage.textContent = message;
}

// ─── API Key Input ───
apiKeyInput.addEventListener("input", () => {
  const value = apiKeyInput.value.trim();
  btnSave.disabled = value.length < 10;
  keyError.classList.add("hidden");
});

apiKeyInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !btnSave.disabled) {
    submitKey();
  }
});

btnSave.addEventListener("click", submitKey);

async function submitKey() {
  const key = apiKeyInput.value.trim();
  if (key.length < 10) return;

  btnSave.disabled = true;
  btnSave.textContent = "Saving...";

  // Read optional advanced fields
  const hostUrlInput = document.getElementById("host-url-input") as HTMLInputElement | null;
  const supabaseKeyInput = document.getElementById("supabase-key-input") as HTMLInputElement | null;
  const hostUrl = hostUrlInput?.value.trim() || undefined;
  const supabaseAnonKey = supabaseKeyInput?.value.trim() || undefined;

  try {
    const result = await electroview.rpc.request.submitApiKey({ key, hostUrl, supabaseAnonKey });
    if (result.success) {
      // Bun side will send setupComplete message
    } else {
      keyError.textContent = result.error || "Failed to save API key";
      keyError.classList.remove("hidden");
      btnSave.disabled = false;
      btnSave.textContent = "Save & Continue";
    }
  } catch (err) {
    keyError.textContent = "Connection error. Please try again.";
    keyError.classList.remove("hidden");
    btnSave.disabled = false;
    btnSave.textContent = "Save & Continue";
  }
}

// ─── Toggle Visibility ───
let isVisible = false;
toggleVisibility.addEventListener("click", () => {
  isVisible = !isVisible;
  apiKeyInput.type = isVisible ? "text" : "password";
});

// ─── External Link ───
document.getElementById("link-gemini")?.addEventListener("click", (e) => {
  e.preventDefault();
  // In ElectroBun, we can't easily open system browser from view side.
  // The link is for informational purposes.
  window.open("https://aistudio.google.com/apikey", "_blank");
});
