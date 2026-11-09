"""Actual driver/device/dependency preflight; fixtures never establish GPU execution."""
import csv
import io
import math
import os
import subprocess
from model_resolver import require


def query_gpus():
    query = "index,name,uuid,driver_version,memory.total,memory.free,memory.used,utilization.gpu"
    result = subprocess.run(["nvidia-smi", "--query-gpu=" + query, "--format=csv,noheader,nounits"],
                            capture_output=True, text=True, check=True, timeout=20)
    return parse_gpu_csv(result.stdout)


def parse_gpu_csv(text):
    records = []
    for row in csv.reader(io.StringIO(text)):
        require(len(row) == 8, "NVIDIA_SMI_INVALID")
        index, name, uuid, driver, total, free, used, utilization = [part.strip() for part in row]
        values = [int(value) for value in (index, total, free, used, utilization)]
        require(all(value >= 0 for value in values) and 0 < values[1] and values[2] <= values[1]
                and values[3] <= values[1] and values[4] <= 100, "NVIDIA_SMI_INVALID")
        require(all(part.isdigit() for part in driver.split(".")), "NVIDIA_DRIVER_INVALID")
        records.append({"index": values[0], "name": name, "uuid": uuid, "driver": driver,
                        "totalBytes": values[1] * 1024 ** 2, "freeBytes": values[2] * 1024 ** 2,
                        "usedBytes": values[3] * 1024 ** 2, "utilizationPercent": values[4]})
    require(records and len({r["index"] for r in records}) == len(records), "GPU_MISSING")
    return records


def validate_resources(config, gpus, ram_available, torch_info):
    require(gpus, "GPU_MISSING")
    selected = next((gpu for gpu in gpus if gpu["index"] == 0), None)
    require(selected is not None and "T4" in selected["name"], "SINGLE_T4_REQUIRED")
    require(all(type(value) in (int, float) and math.isfinite(value) and value >= 0
                for value in [selected["totalBytes"], selected["freeBytes"], torch_info["freeBytes"]]), "GPU_MEMORY_INVALID")
    driver = tuple(int(part) for part in selected["driver"].split("."))
    require(driver >= (525, 60, 13), "NVIDIA_DRIVER_TOO_OLD")
    require(torch_info["version"] == "2.8.0+cu126" and torch_info["cuda"] == "12.6", "CUDA_TORCH_VERSION_MISMATCH")
    require(torch_info["available"] is True and torch_info["deviceCount"] == 1
            and "T4" in torch_info["deviceName"]
            and torch_info["capability"] == [7, 5] and "sm_75" in torch_info["architectures"]
            and torch_info["deviceOperationPassed"] is True, "CUDA_DEVICE_CHECK_FAILED")
    require(torch_info["uuid"].lower().removeprefix("gpu-") == selected["uuid"].lower().removeprefix("gpu-"), "GPU_INDEX_UUID_MISMATCH")
    require(selected["totalBytes"] >= config["resources"]["minGpuTotalGiB"] * 1024 ** 3
            and min(selected["freeBytes"], torch_info["freeBytes"]) >= config["resources"]["minGpuFreeGiB"] * 1024 ** 3,
            "GPU_MEMORY_INSUFFICIENT")
    require(type(ram_available) is int and ram_available >= config["resources"]["minRamAvailableGiB"] * 1024 ** 3,
            "CPU_RAM_INSUFFICIENT")
    return {"selectedGpu": selected, "allPhysicalGpus": gpus, "visibleGpuCount": 1,
            "torch": torch_info, "cpuRamAvailableBytes": ram_available,
            "gpuLoadingTested": False, "gpuInferenceTested": False, "fit": "CONDITIONAL_UNMEASURED"}


def actual_preflight(config):
    from bootstrap import environment_report
    environment = environment_report(config)
    require(os.environ.get("CUDA_VISIBLE_DEVICES") == "0", "SINGLE_GPU_VISIBILITY_REQUIRED")
    require(os.environ.get("CUDA_DEVICE_ORDER") == "PCI_BUS_ID", "GPU_DEVICE_ORDER_REQUIRED")
    gpus = query_gpus()
    import torch
    import psutil
    require(torch.cuda.is_available(), "CUDA_UNAVAILABLE")
    require(torch.cuda.device_count() == 1, "SINGLE_GPU_VISIBILITY_REQUIRED")
    require(torch.version.cuda == "12.6", "CUDA_TORCH_VERSION_MISMATCH")
    # A CUDA wheel alone is not proof: exercise an actual T4 FP16 operation and synchronize.
    with torch.inference_mode():
        tensor = torch.ones((32, 32), device="cuda:0", dtype=torch.float16)
        result = tensor @ tensor
        torch.cuda.synchronize(0)
        passed = bool(torch.isfinite(result).all()) and float(result[0, 0]) == 32
        del tensor, result
    torch.cuda.empty_cache()
    info = {"version": torch.__version__, "cuda": torch.version.cuda, "available": True,
            "deviceName": torch.cuda.get_device_name(0),
            "uuid": str(torch.cuda.get_device_properties(0).uuid),
            "deviceCount": torch.cuda.device_count(), "capability": list(torch.cuda.get_device_capability(0)),
            "architectures": torch.cuda.get_arch_list(), "freeBytes": torch.cuda.mem_get_info(0)[0],
            "deviceOperationPassed": passed}
    memory = psutil.virtual_memory()
    return validate_resources(config, gpus, int(memory.available), info) | {"environment": environment, "cpuRamTotalBytes": int(memory.total)}
