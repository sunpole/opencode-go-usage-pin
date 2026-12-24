// Server part of Go Usage Pin: resolves active OpenCode provider connections and
// serves normalized usage limits to the GUI part over the RPC contract.
import { Plugin } from "@opencode/plugin";
import { GoUsagePinRpc } from "./rpc.mjs";
import { createLimitsService } from "./provider-limits.mjs";

export default Plugin.define({
  id: "go-usage-pin",
  async setup(ctx) {
    const limits = createLimitsService(ctx);
    const registration = await ctx.rpc.register(GoUsagePinRpc, {
      getLimits: (input, rpcContext) =>
        limits.getLimits(input, rpcContext && rpcContext.signal ? rpcContext.signal : undefined),
    });
    return () => {
      try {
        void registration.dispose();
      } catch {
        // already disposed
      }
    };
  },
});
