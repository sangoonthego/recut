"""Pinned image graphs for a selectable FLUX profile, independent of the Worker wire schema."""

import re
from copy import deepcopy

from protocol import SHA, digest, validate

FILE = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}")
GRAPH_ID = re.compile(r"[1-9][0-9]{0,6}")
SETTINGS = {"steps", "guidance", "sampler", "scheduler"}
DYNAMIC = {"prompt", "seed", "width", "height", "output"}
CORE_NODES = {"UNETLoader", "CLIPLoader", "VAELoader", "CLIPTextEncode", "ConditioningZeroOut", "RandomNoise",
              "KSamplerSelect", "Flux2Scheduler", "EmptyFlux2LatentImage", "LoadImage", "VAEEncode",
              "ReferenceLatent", "CFGGuider", "SamplerCustomAdvanced", "VAEDecode", "SaveImage",
              "ImageScaleToTotalPixels", "GetImageSize"}
SOCKETS = {
    "prompt": {("CLIPTextEncode", "text")}, "seed": {("RandomNoise", "noise_seed")},
    "width": {("EmptyFlux2LatentImage", "width"), ("Flux2Scheduler", "width")},
    "height": {("EmptyFlux2LatentImage", "height"), ("Flux2Scheduler", "height")},
    "steps": {("Flux2Scheduler", "steps")}, "guidance": {("CFGGuider", "cfg")},
    "sampler": {("KSamplerSelect", "sampler_name")}, "output": {("SaveImage", "filename_prefix")},
}
HISTORICAL_LAYOUT = "flux3-reference-multilatent"
HISTORICAL_NODES = {"UNETLoader", "CLIPLoader", "VAELoader", "CLIPTextEncode", "ConditioningZeroOut",
                    "EmptyFlux2LatentImage", "LoadImage", "ReferenceMultiLatent", "KSampler", "VAEDecode", "SaveImage"}
HISTORICAL_SOCKETS = {
    **SOCKETS,
    "seed": {("KSampler", "seed")}, "steps": {("KSampler", "steps")},
    "guidance": {("KSampler", "cfg")}, "sampler": {("KSampler", "sampler_name")},
    "scheduler": {("KSampler", "scheduler")},
    "width": {("EmptyFlux2LatentImage", "width")}, "height": {("EmptyFlux2LatentImage", "height")},
}


def require(condition, code):
    if not condition:
        raise ValueError(code)


def input_specs(schema, values):
    """Resolve only the flattened fields exposed by the selected V3 inputs."""
    required = set()
    specs = {}
    for name, declaration in (schema.get("required", {}) | schema.get("optional", {})).items():
        mandatory = name in schema.get("required", {})
        kind = declaration[0]
        if kind == "COMFY_DYNAMICCOMBO_V3":
            if not mandatory and name not in values:
                continue
            options = declaration[1]["options"]
            chosen = [option for option in options if option["key"] == values.get(name)]
            require(len(chosen) == 1, "WORKFLOW_DYNAMICCOMBO_OPTION")
            specs[name] = [[option["key"] for option in options]]
            selected = chosen[0]["inputs"]
            for group in ("required", "optional"):
                for key, item in selected.get(group, {}).items():
                    flattened = f"{name}.{key}"
                    specs[flattened] = item
                    if group == "required":
                        required.add(flattened)
        elif kind == "COMFY_AUTOGROW_V3":
            template = declaration[1]["template"]
            prefix, minimum, maximum = template["prefix"], template["min"], template["max"]
            fields = template["input"].get("required", {}) | template["input"].get("optional", {})
            require(isinstance(prefix, str) and len(fields) == 1 and prefix in fields
                    and type(minimum) is int and type(maximum) is int and 0 <= minimum <= maximum,
                    "WORKFLOW_AUTOGROW_SCHEMA")
            root = f"{name}.{prefix}"
            keys = [key for key in values if key.startswith(f"{name}.")]
            indices = []
            for key in keys:
                match = re.fullmatch(re.escape(root) + r"(0|[1-9][0-9]{0,3})", key)
                require(match is not None, "WORKFLOW_AUTOGROW_INDEX")
                indices.append(int(match[1]))
                specs[key] = fields[prefix]
            if mandatory or indices:
                require(minimum <= len(indices) <= maximum and sorted(indices) == list(range(len(indices))),
                        "WORKFLOW_AUTOGROW_COUNT")
            continue
        else:
            specs[name] = declaration
        if mandatory:
            required.add(name)
    return required, specs


def validate_graph(graph, output, object_info=None):
    require(isinstance(graph, dict) and 1 <= len(graph) <= 80 and output in graph, "WORKFLOW_INVALID")
    require(all(GRAPH_ID.fullmatch(key) for key in graph), "WORKFLOW_NODE_ID")
    seen, active = set(), set()

    def visit(key):
        require(key not in active and key in graph, "WORKFLOW_INVALID_LINK")
        if key in seen:
            return
        active.add(key)
        node = graph[key]
        require(isinstance(node, dict) and set(node) == {"class_type", "inputs"}
                and isinstance(node["class_type"], str) and isinstance(node["inputs"], dict), "WORKFLOW_NODE_INVALID")
        info = object_info.get(node["class_type"]) if object_info is not None else None
        specs = {}
        if object_info is not None:
            require(isinstance(info, dict), "WORKFLOW_NODE_UNAVAILABLE")
            required, specs = input_specs(info["input"], node["inputs"])
            require(required <= node["inputs"].keys() <= specs.keys(), "WORKFLOW_SOCKET_INVALID")
        for name, value in node["inputs"].items():
            allowed = specs[name][0] if info is not None else None
            if isinstance(value, list):
                require(len(value) == 2 and isinstance(value[0], str) and type(value[1]) is int and value[1] >= 0,
                        "WORKFLOW_INVALID_LINK")
                visit(value[0])
                if info is not None:
                    outputs = object_info[graph[value[0]]["class_type"]]["output"]
                    require(value[1] < len(outputs) and outputs[value[1]] == allowed, "WORKFLOW_LINK_TYPE")
            else:
                require(type(value) in (str, int, float, bool), "WORKFLOW_NODE_VALUE")
                if info is not None and node["class_type"] == "LoadImage" and name == "image":
                    # This combo enumerates the current input directory, which changes after staging.
                    # The authenticated Comfy upload confirms the basename before the actual submit.
                    require(isinstance(allowed, list) and isinstance(value, str) and FILE.fullmatch(value),
                            "WORKFLOW_REFERENCE_FILENAME")
                elif isinstance(allowed, list):
                    require(value in allowed, "WORKFLOW_NODE_ENUM")
                elif info is not None:
                    options = specs[name][1] if len(specs[name]) > 1 else {}
                    types = {"INT": (int,), "FLOAT": (int, float), "STRING": (str,), "BOOLEAN": (bool,)}
                    require(type(value) in types.get(allowed, ()), "WORKFLOW_NODE_VALUE")
                    if type(value) in (int, float):
                        require(options.get("min", -float("inf")) <= value <= options.get("max", float("inf")),
                                "WORKFLOW_NODE_RANGE")
        active.remove(key)
        seen.add(key)

    visit(output)
    require(seen == graph.keys() and graph[output]["class_type"] == "SaveImage", "WORKFLOW_OUTPUT_INVALID")
    require(sum(node["class_type"] == "SaveImage" for node in graph.values()) == 1, "WORKFLOW_OUTPUT_INVALID")


class FluxProfile:
    def __init__(self, document, *, simulation):
        self.document = deepcopy(document)
        self.capabilities = validate("Profile", self.document["capabilities"])
        self.templates = self.document["templates"]
        self.settings = self.document["settings"]
        self.models = self.document["models"]
        self.historical_layout = self.document.get("graphLayout") == HISTORICAL_LAYOUT
        accepted = {"SYNTHETIC"} if simulation else {"OPERATOR_PINNED", "HISTORICAL_STATIC"}
        require(self.document["evidence"] in accepted,
                "WORKFLOW_PROFILE_EVIDENCE")
        require(self.capabilities["maxConcurrency"] == 1 and self.capabilities["cancellation"] == "QUEUED",
                "WORKFLOW_PROFILE_LIMITS")
        require(self.capabilities["workflowDigest"] == digest(self.templates)
                and self.capabilities["modelDigest"] == digest(self.models), "WORKFLOW_PROFILE_DIGEST")
        require(set(self.templates) == {str(i) for i in range(1, self.capabilities["maxReferences"] + 1)}
                and set(self.settings) == SETTINGS, "WORKFLOW_PROFILE_SHAPE")
        require(set(self.models) == {"diffusion", "text_encoder", "vae"}
                and len({entry["path"] for entry in self.models.values()}) == 3, "WORKFLOW_MODEL_PINS")
        for entry in self.models.values():
            require(type(entry["sizeBytes"]) is int and entry["sizeBytes"] > 0 and SHA.fullmatch(entry["sha256"])
                    and all(isinstance(entry[field], str) and entry[field] for field in
                            ("path", "revision", "quantization")), "WORKFLOW_MODEL_PINS")
        require(isinstance(self.document["comfyRevision"], str) and self.document["comfyRevision"]
                and isinstance(self.document["workflowVersion"], str) and self.document["workflowVersion"],
                "WORKFLOW_RUNTIME_PINS")
        for count, template in self.templates.items():
            count = int(count)
            expected = DYNAMIC | {f"reference{i}" for i in range(1, count + 1)}
            names = set(template["bindings"])
            nodes = {node["class_type"] for node in template["graph"].values()}
            if self.historical_layout:
                require(nodes == HISTORICAL_NODES and names == expected | SETTINGS, "WORKFLOW_CORE_NODE_REQUIRED")
                self._validate_historical_path(template, count)
            else:
                require(nodes <= CORE_NODES and {"ReferenceLatent", "Flux2Scheduler"} <= nodes,
                        "WORKFLOW_CORE_NODE_REQUIRED")
                require(expected <= names <= expected | (SETTINGS - {"scheduler"})
                        and self.settings["scheduler"] == "flux2", "WORKFLOW_BINDINGS_INVALID")
            for field, allowed in (HISTORICAL_SOCKETS if self.historical_layout else SOCKETS).items():
                if field in names:
                    require({(template["graph"][node]["class_type"], socket)
                             for node, socket in template["bindings"][field]} == allowed, "WORKFLOW_BINDINGS_INVALID")
            require(template["bindings"]["output"] == [[template["output"], "filename_prefix"]],
                    "WORKFLOW_BINDINGS_INVALID")
            self._bind(template, {name: template["graph"][sockets[0][0]]["inputs"][sockets[0][1]]
                                  for name, sockets in template["bindings"].items()})

    def _validate_historical_path(self, template, count):
        graph, bindings = template["graph"], template["bindings"]
        multi_ids = [key for key, node in graph.items() if node["class_type"] == "ReferenceMultiLatent"]
        require(len(multi_ids) == 1, "WORKFLOW_REFERENCE_CONDITIONING")
        multi_id = multi_ids[0]
        multi = graph[multi_id]["inputs"]
        sources = []
        for index in range(count):
            (source, socket), = bindings[f"reference{index + 1}"]
            require(socket == "image" and graph[source]["class_type"] == "LoadImage"
                    and multi.get(f"images.image{index}") == [source, 0], "WORKFLOW_REFERENCE_ORDER")
            sources.append(source)
        image_fields = {key for key in multi if key.startswith("images.")}
        require(len(set(sources)) == count and image_fields == {f"images.image{i}" for i in range(count)},
                "WORKFLOW_REFERENCE_COUNT")
        (sampler_id, _), = bindings["seed"]
        sampler = graph[sampler_id]["inputs"]
        output = graph[template["output"]]["inputs"]["images"]
        require(multi.get("resolution") == "resize" and multi.get("resolution.megapixels") == 0.5
                and multi.get("vae") and multi["vae"][1] == 0 and graph[multi["vae"][0]]["class_type"] == "VAELoader"
                and sampler["positive"] == [multi_id, 0] and sampler["negative"] == [multi_id, 1]
                and sampler["denoise"] == 1.0 and output[1] == 0 and graph[output[0]]["class_type"] == "VAEDecode"
                and graph[output[0]]["inputs"] == {"samples": [sampler_id, 0], "vae": multi["vae"]},
                "WORKFLOW_REFERENCE_CONDITIONING")

    def _bind(self, template, values):
        graph = deepcopy(template["graph"])
        validate_graph(graph, template["output"])
        used = set()
        for name, sockets in template["bindings"].items():
            require(isinstance(sockets, list) and sockets, "WORKFLOW_BINDINGS_INVALID")
            for node, key in sockets:
                original = graph[node]["inputs"][key]
                value = values[name]
                require((node, key) not in used and (type(original) is type(value)
                        or type(original) in (int, float) and type(value) in (int, float)), "WORKFLOW_BINDING_TYPE")
                if name.startswith("reference"):
                    require(graph[node]["class_type"] == "LoadImage" and key == "image", "WORKFLOW_REFERENCE_BINDING")
                used.add((node, key))
                graph[node]["inputs"][key] = value
        require({key for key, node in graph.items() if node["class_type"] == "LoadImage"}
                == {node for node, socket in used if socket == "image" and graph[node]["class_type"] == "LoadImage"},
                "WORKFLOW_UNBOUND_REFERENCE")
        return graph

    def verify_request(self, request):
        p = self.capabilities
        require((request["profileId"], request["workflowDigest"], request["modelDigest"]) ==
                (p["id"], p["workflowDigest"], p["modelDigest"]), "WORKFLOW_PROFILE_MISMATCH")
        require(1 <= len(request["references"]) <= p["maxReferences"] and
                len(request["prompt"].encode("utf-8")) <= p["maxPromptBytes"], "WORKFLOW_PROFILE_LIMITS")
        require([ref["slot"] for ref in request["references"]] == list(range(1, len(request["references"]) + 1)),
                "WORKFLOW_REFERENCE_ORDER")
        inference = request["inference"]
        dimensions = {k: inference[k] for k in ("width", "height")}
        require(dimensions in p["sizes"] and all(inference[k] == v for k, v in self.settings.items()),
                "WORKFLOW_INFERENCE_UNSUPPORTED")

    def compile(self, request, filenames, output_prefix, object_info=None):
        self.verify_request(request)
        require(len(filenames) == len(request["references"]) and len(filenames) == len(set(filenames))
                and all(isinstance(name, str) and FILE.fullmatch(name) for name in [*filenames, output_prefix]),
                "WORKFLOW_FILENAME_INVALID")
        template = self.templates[str(len(filenames))]
        values = {**request["inference"], "prompt": request["prompt"], "output": output_prefix,
                  **{f"reference{i}": name for i, name in enumerate(filenames, 1)}}
        graph = self._bind(template, values)
        validate_graph(graph, template["output"], object_info)
        return graph, template["output"]
