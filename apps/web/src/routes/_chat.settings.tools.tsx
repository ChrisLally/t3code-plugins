import { createFileRoute } from "@tanstack/react-router";
import { ToolsSettingsHost } from "../plugins/ToolsHost";

export const Route = createFileRoute("/_chat/settings/tools")({ component: ToolsSettingsHost });
