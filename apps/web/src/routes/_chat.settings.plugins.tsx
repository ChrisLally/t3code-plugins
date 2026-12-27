import { createFileRoute } from "@tanstack/react-router";
import { PluginsPanel } from "../plugins/PluginsPanel";

export const Route = createFileRoute("/_chat/settings/plugins")({ component: PluginsPanel });
