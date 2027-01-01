import { createFileRoute } from "@tanstack/react-router";
import { PluginsPanel } from "../plugins/manager/PluginsPanel";

export const Route = createFileRoute("/_chat/settings/plugins")({ component: PluginsPanel });
