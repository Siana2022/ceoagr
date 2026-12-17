export type OrgAiSettings = {
  enabled: boolean;
  endpoint: string;
  model: string;
};

export const EMPTY_AI_SETTINGS: OrgAiSettings = { enabled: false, endpoint: "", model: "" };
