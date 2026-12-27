export interface AssistantSettingsPlugin {
  openAssistantSettings(): Promise<void>;
}

const AssistantSettings: AssistantSettingsPlugin = {
  openAssistantSettings: async () => {
    if (typeof window !== 'undefined' && window.AndroidNative?.openAssistantSettings) {
      window.AndroidNative.openAssistantSettings();
      return;
    }
    if (typeof window !== 'undefined' && window.AndroidNative?.showToast) {
      window.AndroidNative.showToast('Open Settings > Apps > Default Apps > Digital Assistant');
      return;
    }
    console.info('AssistantSettings: open Settings > Default Apps > Digital Assistant on Android.');
  }
};

export default AssistantSettings;
