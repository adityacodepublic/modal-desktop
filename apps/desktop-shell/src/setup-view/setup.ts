import { Electroview } from "electrobun/view";
import { type SetupViewRPCType } from "../shared/setup-rpc-types";

const USER_NAME_MAX_LENGTH = 128;

const stepElements = {
  bun: document.getElementById("step-bun")!,
  opencode: document.getElementById("step-opencode")!,
  openchamber: document.getElementById("step-openchamber")!,
  packages: document.getElementById("step-packages")!,
  agents: document.getElementById("step-agents")!,
};

const keySection = document.getElementById("key-section")!;
const userNameInput = document.getElementById("user-name-input") as HTMLInputElement;
const apiKeyInput = document.getElementById("api-key-input") as HTMLInputElement;
const btnSave = document.getElementById("btn-save") as HTMLButtonElement;
const toggleVisibility = document.getElementById("toggle-visibility")!;
const keyError = document.getElementById("key-error")!;
const errorBanner = document.getElementById("error-banner")!;
const errorMessage = document.getElementById("error-message")!;
const completeSection = document.getElementById("complete-section")!;
const setupSteps = document.getElementById("setup-steps")!;
const existingKeyNote = document.getElementById("existing-key-note")!;

let hasExistingApiKey = false;

const rpc = Electroview.defineRPC<SetupViewRPCType>({
  handlers: {
    requests: {},
    messages: {
      setupProgress: (data) => {
        updateStep(data.step, data.label, data.status, data.detail);
      },
      showSetupForm: ({ hasExistingApiKey: hasSavedApiKey, userName }) => {
        hasExistingApiKey = hasSavedApiKey;
        userNameInput.value = userName || "";
        apiKeyInput.value = "";
        existingKeyNote.classList.toggle("hidden", !hasExistingApiKey);
        keySection.classList.remove("hidden");
        updateSaveButtonState();
        if (userNameInput.value.trim().length > 0) {
          apiKeyInput.focus();
        } else {
          userNameInput.focus();
        }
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
  detail?: string,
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

function updateSaveButtonState() {
  const userName = userNameInput.value.trim();
  const key = apiKeyInput.value.trim();
  const hasValidUserName = userName.length > 0 && userName.length <= USER_NAME_MAX_LENGTH;
  const hasValidKey = hasExistingApiKey || key.length >= 10;
  btnSave.disabled = !(hasValidUserName && hasValidKey);
}

userNameInput.addEventListener("input", () => {
  updateSaveButtonState();
  keyError.classList.add("hidden");
});

apiKeyInput.addEventListener("input", () => {
  updateSaveButtonState();
  keyError.classList.add("hidden");
});

userNameInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !btnSave.disabled) {
    void submitKey();
  }
});

apiKeyInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !btnSave.disabled) {
    void submitKey();
  }
});

btnSave.addEventListener("click", () => {
  void submitKey();
});

async function submitKey() {
  const userName = userNameInput.value.trim();
  const key = apiKeyInput.value.trim();

  if (!userName || userName.length > USER_NAME_MAX_LENGTH) {
    keyError.textContent = `User name is required and must be ${USER_NAME_MAX_LENGTH} characters or fewer.`;
    keyError.classList.remove("hidden");
    return;
  }

  if (!hasExistingApiKey && key.length < 10) {
    return;
  }

  btnSave.disabled = true;
  btnSave.textContent = "Saving...";

  const hostUrlInput = document.getElementById("host-url-input") as HTMLInputElement | null;
  const supabaseKeyInput = document.getElementById("supabase-key-input") as HTMLInputElement | null;
  const hostUrl = hostUrlInput?.value.trim() || undefined;
  const supabaseAnonKey = supabaseKeyInput?.value.trim() || undefined;

  try {
    const result = await electroview.rpc.request.submitApiKey({
      key,
      userName,
      hostUrl,
      supabaseAnonKey,
    });

    if (!result.success) {
      keyError.textContent = result.error || "Failed to save setup data";
      keyError.classList.remove("hidden");
      btnSave.disabled = false;
      btnSave.textContent = "Save & Continue";
    }
  } catch {
    keyError.textContent = "Connection error. Please try again.";
    keyError.classList.remove("hidden");
    btnSave.disabled = false;
    btnSave.textContent = "Save & Continue";
  }
}

let isVisible = false;
toggleVisibility.addEventListener("click", () => {
  isVisible = !isVisible;
  apiKeyInput.type = isVisible ? "text" : "password";
});

document.getElementById("link-gemini")?.addEventListener("click", (event) => {
  event.preventDefault();
  window.open("https://aistudio.google.com/apikey", "_blank");
});
