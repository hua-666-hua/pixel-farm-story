from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import save_service, task_service

router = APIRouter(prefix="/api/tasks", tags=["任务"])


def _get_save(current_user: dict, db: Session):
    return save_service.get_or_create_save(db, current_user["id"])


@router.get("")
def list_tasks(current_user: dict = Depends(get_current_user),
               db: Session = Depends(get_db)):
    return {"tasks": task_service.list_tasks(_get_save(current_user, db))}


@router.post("/{task_id}/accept")
def accept(task_id: str,
           current_user: dict = Depends(get_current_user),
           db: Session = Depends(get_db)):
    return task_service.accept(db, _get_save(current_user, db), task_id)


@router.post("/{task_id}/deliver")
def deliver(task_id: str,
            current_user: dict = Depends(get_current_user),
            db: Session = Depends(get_db)):
    return task_service.deliver(db, _get_save(current_user, db), task_id)
