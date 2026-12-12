import { callMethod } from "./host";

// Email backend generalization: route host-UI email READ calls through the
// `@rightplace/email.<verb>` applet methods — which compose the generic
// `email_db_query` / `email_blob_*` primitives — instead of the dedicated
// `email_*` Tauri commands (which are being removed). Uses the pre-existing
// trusted host→method bridge (`cmd_method_invoke_devtool`, CallerType::Rust,
// permission-bypass) — no new Tauri command.
//
// NOTE: host UI and the sidecar bundle can update independently. Read callers
// must preserve compatibility with the currently installed bundle response
// while an update rolls out; do not make a UI render depend on a same-version
// sidecar replacement.
//
// Param shapes are FLAT and match the method's Zod schema exactly (the old cmds
// nested some args under `params` — unwrap them when migrating call sites).
export function callEmail<T>(
  verb: string,
  params: Record<string, unknown> = {},
): Promise<T> {
  return callMethod<T>(verb, params);
}
