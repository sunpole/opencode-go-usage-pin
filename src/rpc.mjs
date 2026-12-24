// RPC contract shared by the server part and the GUI part (called by id through Server.RpcAsync).
import { Rpc } from "@opencode/plugin/rpc";

const meterSchema = {
  type: "object",
  properties: {
    percent: { type: "number" },
    limited: { type: "boolean" },
    resetsAt: { type: "number" },
  },
  required: ["percent", "limited"],
  additionalProperties: false,
};

const metersSchema = {
  type: "object",
  properties: {
    rolling: meterSchema,
    weekly: meterSchema,
    monthly: meterSchema,
  },
  additionalProperties: false,
};

const providerSchema = {
  type: "object",
  properties: {
    id: { type: "string" },
    label: { type: "string" },
    status: { type: "string", enum: ["ok", "error", "unavailable", "missing"] },
    error: { type: "string" },
    meters: metersSchema,
  },
  required: ["id", "label", "status"],
  additionalProperties: false,
};

const outputSchema = {
  type: "object",
  properties: {
    fetchedAt: { type: "number" },
    providers: {
      type: "array",
      items: providerSchema,
    },
  },
  required: ["fetchedAt", "providers"],
  additionalProperties: false,
};

export const GoUsagePinRpc = Rpc.define({
  id: "goUsagePin",
  methods: {
    getLimits: {
      input: {
        type: "object",
        properties: {
          refresh: { type: "boolean" },
        },
        additionalProperties: false,
      },
      output: outputSchema,
    },
  },
  events: {},
});
