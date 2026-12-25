from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.deps import get_current_user
from ..db.session import get_db
from ..services import npc_chat_service, save_service
from ..services.save_service import load_world_config

router = APIRouter(prefix="/api/npc", tags=["NPC智能体"])


class ChatRequest(BaseModel):
    npc_id: str
    message: str = Field(..., min_length=1, max_length=200)
    gift_item_id: str | None = None  # 5B 实现送礼通道，基础版忽略


@router.post("/chat")
def chat(body: ChatRequest,
         current_user: dict = Depends(get_current_user),
         db: Session = Depends(get_db)):
    cfg = load_world_config()
    npc = next((n for n in cfg["npcs"] if n["npc_id"] == body.npc_id), None)
    if npc is None:
        raise HTTPException(status_code=404, detail="NPC不存在")
    save = save_service.get_or_create_save(db, current_user["id"])
    session = npc_chat_service.get_or_create_session(db, current_user["id"],
                                                     npc["npc_id"], save.slot)
    return npc_chat_service.chat(db, save, session, npc, body.message,
                                 gift_item_id=body.gift_item_id)
