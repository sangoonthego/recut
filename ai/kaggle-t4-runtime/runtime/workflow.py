"""Official 5B template-derived API graph and source/live-node socket validation."""
import hashlib
import json
import math
import struct
import zlib
from pathlib import Path
from model_resolver import require, regular


def validate_png(data, channels):
    require(data.startswith(b"\x89PNG\r\n\x1a\n") and len(data) > 33, "MODEL_IMAGE_INVALID")
    position, compressed, header, ended = 8, [], False, False
    while position + 12 <= len(data):
        length = int.from_bytes(data[position:position + 4], "big")
        kind = data[position + 4:position + 8]
        require(length <= 32 * 1024 * 1024 and position + length + 12 <= len(data), "MODEL_IMAGE_INVALID")
        body = data[position + 8:position + 8 + length]
        crc = int.from_bytes(data[position + 8 + length:position + 12 + length], "big")
        require(zlib.crc32(kind + body) & 0xffffffff == crc, "MODEL_IMAGE_INVALID")
        if not header:
            require(kind == b"IHDR" and length == 13
                    and struct.unpack(">IIBBBBB", body) == (704, 1280, 8, 2 if channels == 3 else 0, 0, 0, 0), "MODEL_IMAGE_INVALID")
            header = True
        elif kind == b"IHDR":
            require(False, "MODEL_IMAGE_INVALID")
        if kind == b"IDAT":
            compressed.append(body)
        if kind == b"IEND":
            require(length == 0 and position + 12 == len(data), "MODEL_IMAGE_INVALID")
            ended = True
            break
        position += length + 12
    require(header and ended and compressed, "MODEL_IMAGE_INVALID")
    expected = (1 + 704 * channels) * 1280
    decoder = zlib.decompressobj()
    try:
        pixels = decoder.decompress(b"".join(compressed), expected + 1)
    except zlib.error as error:
        raise ValueError("MODEL_IMAGE_INVALID") from error
    require(decoder.eof and not decoder.unused_data and len(pixels) == expected
            and all(pixels[row * (1 + 704 * channels)] <= 4 for row in range(1280)), "MODEL_IMAGE_INVALID")


def source_inputs(bundle, probe_id="research-hero-01"):
    from verify_bundle import verify_bundle
    root = regular(bundle, directory=True)
    manifest_bytes = regular(root / "bundle-manifest.json").read_bytes()
    verified = verify_bundle(root)
    require((root / "bundle-manifest.json").read_bytes() == manifest_bytes, "INPUT_CHANGED")
    inventory = json.loads(manifest_bytes)["files"]
    def checked(path):
        data = regular(root / path).read_bytes()
        require(len(data) == inventory[path]["bytes"] and hashlib.sha256(data).hexdigest() == inventory[path]["sha256"], "INPUT_HASH_MISMATCH")
        return data
    def read(path):
        return json.loads(checked("experiment/" + path))
    shots, prompts = read("planning/shot-manifest.json"), read("planning/prompt-manifest.json")
    probes = [p for p in shots["researchProbes"] if p["id"] == probe_id]
    selected = [p for p in prompts["prompts"] if p.get("probeId") == probe_id]
    require(probe_id == "research-hero-01" and len(probes) == len(selected) == 1, "PROBE_INVALID")
    probe, prompt = probes[0], selected[0]
    require(probe["parentSceneId"] == prompt["parentSceneId"] == "scene_4"
            and prompt["shotId"] == probe["parentShotId"] and probe["productOnly"] is True
            and probe["originalDurationSeconds"] == 2.5 and probe["generationDurationSeconds"] == 5
            and prompt["narration"] == prompt["captions"] == "", "PROBE_LINEAGE_INVALID")
    require(isinstance(prompt["positiveText"], str) and prompt["positiveText"].strip(), "PROMPT_INVALID")
    negative = list(dict.fromkeys([*prompt["blocks"]["constraints"], *prompt["negativeConstraints"]]))
    require(negative and all(isinstance(s, str) and s.strip() for s in negative), "PROMPT_INVALID")
    data = checked("experiment/assets/model-input.png")
    validate_png(data, 3)
    validate_png(checked("experiment/assets/model-mask.png"), 1)
    return {"experimentId": verified["experimentId"], "probe": probe, "positive": prompt["positiveText"],
            "negative": "\n".join(negative), "image": data,
            "inputSha256": hashlib.sha256(data).hexdigest(),
            "promptSha256": hashlib.sha256(checked("experiment/planning/prompt-manifest.json")).hexdigest()}


def build_graph(bundle, config, stage="A", probe_id="research-hero-01"):
    require(stage in config["stages"], "STAGE_INVALID")
    inputs = source_inputs(bundle, probe_id)
    graph = json.loads((Path(bundle) / "workflow/wan22-ti2v-api.json").read_text(encoding="utf-8"))
    values = config["stages"][stage]
    graph["6"]["inputs"]["text"] = inputs["positive"]
    graph["7"]["inputs"]["text"] = inputs["negative"]
    graph["55"]["inputs"].update(width=values["width"], height=values["height"], length=values["frames"])
    graph["3"]["inputs"].update(seed=values["seed"], steps=values["steps"], cfg=values["cfg"],
                               sampler_name=values["sampler"], scheduler=values["scheduler"])
    graph["48"]["inputs"]["shift"] = values["shift"]
    graph["57"]["inputs"]["fps"] = values["fps"]
    return graph, inputs


def validate_graph(graph, definitions):
    require(isinstance(graph, dict) and set(graph) == {"37", "38", "39", "56", "55", "6", "7", "48", "3", "8", "57", "58"}, "GRAPH_NODE_SET_INVALID")
    dependencies = {}
    for identity, node in graph.items():
        kind = node.get("class_type")
        require(kind in definitions, "NODE_UNAVAILABLE:" + str(kind))
        schema = definitions[kind]
        required, optional = schema["input"].get("required", {}), schema["input"].get("optional", {})
        require(set(required).issubset(node["inputs"]) and set(node["inputs"]).issubset(set(required) | set(optional)), "NODE_INPUT_SET_INVALID:" + kind)
        dependencies[identity] = []
        for key, value in node["inputs"].items():
            declaration = (required | optional)[key]
            dtype = declaration[0]
            if isinstance(value, list):
                require(len(value) == 2 and str(value[0]) in graph and type(value[1]) is int, "GRAPH_LINK_INVALID")
                target = graph[str(value[0])]
                require(target["class_type"] in definitions, "NODE_UNAVAILABLE:" + str(target["class_type"]))
                outputs = definitions[target["class_type"]]["output"]
                require(0 <= value[1] < len(outputs) and outputs[value[1]] == dtype, "GRAPH_LINK_TYPE_INVALID")
                dependencies[identity].append(str(value[0]))
            elif isinstance(dtype, list):
                require(value in dtype, "NODE_ENUM_INVALID:" + kind + ":" + key)
            else:
                if dtype in ("INT", "FLOAT"):
                    require(type(value) in ((int,) if dtype == "INT" else (int, float))
                            and math.isfinite(value), "NODE_NUMBER_INVALID")
                    bounds = declaration[1] if len(declaration) > 1 else {}
                    require(bounds.get("min", -math.inf) <= value <= bounds.get("max", math.inf), "NODE_NUMBER_INVALID")
                elif dtype == "STRING":
                    require(isinstance(value, str), "NODE_STRING_INVALID")
                else:
                    require(False, "GRAPH_REQUIRED_LINK_MISSING")
    visited, active = set(), set()
    def visit(identity):
        require(identity not in active, "GRAPH_CYCLE")
        if identity in visited:
            return
        active.add(identity)
        for target in dependencies[identity]:
            visit(target)
        active.remove(identity)
        visited.add(identity)
    visit("58")
    require(visited == set(graph), "GRAPH_DISCONNECTED")
    require(graph["37"]["class_type"] == "UnetLoaderGGUF"
            and graph["38"]["class_type"] == "CLIPLoader" and graph["38"]["inputs"]["type"] == "wan"
            and graph["38"]["inputs"]["device"] == "cpu"
            and graph["55"]["class_type"] == "Wan22ImageToVideoLatent"
            and graph["55"]["inputs"]["start_image"] == ["56", 0]
            and graph["55"]["inputs"]["batch_size"] == 1
            and graph["3"]["inputs"]["latent_image"] == ["55", 0]
            and graph["58"]["class_type"] == "SaveVideo", "I2V_CONDITIONING_INVALID")
    latent = graph["55"]["inputs"]
    require(latent["width"] % 32 == latent["height"] % 32 == 0 and (latent["length"] - 1) % 4 == 0, "WAN_DIMENSIONS_INVALID")
    return {"valid": True, "nodes": len(graph), "conditioning": "Wan22ImageToVideoLatent.start_image",
            "maskUsage": "evaluation-only"}
