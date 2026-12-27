import { createFileRoute } from "@tanstack/react-router";
import { PluginDeviceApprovalPage } from "../plugins/host";

export const Route = createFileRoute("/connect_/device")({
  component: PluginDeviceApprovalPage,
});
