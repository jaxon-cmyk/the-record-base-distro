from __future__ import annotations

import asyncio
import logging
import os
from dataclasses import dataclass
from datetime import timedelta

from temporalio import activity, workflow
from temporalio.client import Client
from temporalio.worker import Worker


logger = logging.getLogger("crm.worker")


@dataclass
class CRMJob:
    workspace_id: str
    job_type: str
    payload: dict[str, object]


@activity.defn
async def record_job_checkpoint(job: CRMJob) -> dict[str, str]:
    """Initial durable activity used to prove worker execution and routing.

    Provider adapters will replace or extend this activity as their individual
    contracts are enabled. Payloads are deliberately not logged so tenant data
    cannot leak through the worker's operational logs.
    """

    activity.logger.info(
        "CRM job checkpoint recorded",
        extra={"workspace_id": job.workspace_id, "job_type": job.job_type},
    )
    return {
        "workspace_id": job.workspace_id,
        "job_type": job.job_type,
        "status": "checkpointed",
    }


@workflow.defn
class CRMJobWorkflow:
    @workflow.run
    async def run(self, job: CRMJob) -> dict[str, str]:
        return await workflow.execute_activity(
            record_job_checkpoint,
            job,
            start_to_close_timeout=timedelta(minutes=2),
        )


async def run_worker() -> None:
    address = os.environ["CRM_TEMPORAL_ADDRESS"]
    namespace = os.environ.get("CRM_TEMPORAL_NAMESPACE", "default")
    task_queue = os.environ.get("CRM_TEMPORAL_TASK_QUEUE", "crm-primary")
    client = await Client.connect(address, namespace=namespace)
    logger.info(
        "CRM Temporal worker connected",
        extra={"namespace": namespace, "task_queue": task_queue},
    )
    worker = Worker(
        client,
        task_queue=task_queue,
        workflows=[CRMJobWorkflow],
        activities=[record_job_checkpoint],
    )
    await worker.run()


def main() -> None:
    logging.basicConfig(
        level=os.environ.get("CRM_LOG_LEVEL", "INFO").upper(),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    asyncio.run(run_worker())


if __name__ == "__main__":
    main()
