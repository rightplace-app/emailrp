//! What the Zod parse of `defineMethod` did to params and results, from the
//! JSON Schemas the codegen wrote into `applet.json` from the same Zod
//! objects: undeclared keys are dropped, declared keys come in schema order,
//! and `.default(...)` values fill absent keys. Core validates both against
//! those schemas (desktop-design.md section 19.6), so only the shaping is
//! repeated here.

use serde_json::{Map, Value};
use std::sync::OnceLock;

static MANIFEST: OnceLock<Value> = OnceLock::new();

fn manifest() -> &'static Value {
    MANIFEST.get_or_init(|| serde_json::from_str(include_str!("../../applet.json")).unwrap_or(Value::Null))
}

/// The declared `methods[]` entry of `verb`.
pub fn method(verb: &str) -> Option<&'static Value> {
    let m = manifest();
    let id = m["id"].as_str().unwrap_or_default();
    let name = format!("{id}.{verb}");
    m["methods"].as_array()?.iter().find(|entry| entry["name"].as_str() == Some(name.as_str()))
}

fn type_matches(value: &Value, schema: &Value) -> bool {
    let types: Vec<&str> = match &schema["type"] {
        Value::String(t) => vec![t.as_str()],
        Value::Array(ts) => ts.iter().filter_map(Value::as_str).collect(),
        _ => return true,
    };
    types.iter().any(|t| match *t {
        "null" => value.is_null(),
        "object" => value.is_object(),
        "array" => value.is_array(),
        "string" => value.is_string(),
        "boolean" => value.is_boolean(),
        "integer" => value.as_f64().is_some_and(|f| f.fract() == 0.0),
        "number" => value.is_number(),
        _ => true,
    })
}

/// Shape `value` as the Zod schema behind `schema` would have parsed it.
pub fn shape(value: &Value, schema: &Value) -> Value {
    for union in ["anyOf", "oneOf"] {
        if let Some(branches) = schema[union].as_array() {
            return match branches.iter().find(|branch| type_matches(value, branch)) {
                Some(branch) => shape(value, branch),
                None => value.clone(),
            };
        }
    }
    match value {
        Value::Object(object) => {
            let extra = &schema["additionalProperties"];
            let Some(properties) = schema["properties"].as_object() else {
                // `z.record(...)`: every key, values by the record's schema.
                return Value::Object(object.iter().map(|(k, v)| (k.clone(), if extra.is_object() { shape(v, extra) } else { v.clone() })).collect());
            };
            let mut out = Map::new();
            for (key, property) in properties {
                match object.get(key) {
                    Some(v) => {
                        out.insert(key.clone(), shape(v, property));
                    }
                    None => {
                        if let Some(default) = property.get("default") {
                            out.insert(key.clone(), default.clone());
                        }
                    }
                }
            }
            if extra.is_object() {
                for (key, v) in object {
                    if !properties.contains_key(key) {
                        out.insert(key.clone(), shape(v, extra));
                    }
                }
            }
            Value::Object(out)
        }
        Value::Array(items) if schema["items"].is_object() => Value::Array(items.iter().map(|item| shape(item, &schema["items"])).collect()),
        other => other.clone(),
    }
}

/// The params as the method body saw them.
pub fn params(verb: &str, params: Value) -> Value {
    match method(verb) {
        Some(entry) if entry["paramsSchema"].is_object() => shape(&params, &entry["paramsSchema"]),
        _ => params,
    }
}

/// The result as `returns.parse` handed it back.
pub fn result(verb: &str, result: Value) -> Value {
    match method(verb) {
        Some(entry) if entry["returnsSchema"].is_object() => shape(&result, &entry["returnsSchema"]),
        _ => result,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn strips_orders_and_fills_defaults() {
        let schema = json!({ "type": "object", "properties": {
            "a": { "type": "integer" },
            "b": { "type": "boolean", "default": false },
            "c": { "type": "object", "additionalProperties": {} },
            "d": { "anyOf": [{ "type": "object", "properties": { "x": {} } }, { "type": "null" }] }
        }, "additionalProperties": false });
        let out = shape(&json!({ "z": 1, "c": { "k": 1 }, "a": 2, "d": { "x": 1, "y": 2 } }), &schema);
        assert_eq!(serde_json::to_string(&out).unwrap(), r#"{"a":2,"b":false,"c":{"k":1},"d":{"x":1}}"#);
        assert_eq!(shape(&json!({ "d": null }), &schema)["d"], Value::Null);
    }
}
