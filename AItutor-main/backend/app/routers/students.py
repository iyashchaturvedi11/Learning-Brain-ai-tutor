from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User, Role
from app.schemas import StudentOut
from app.auth import require_teacher

router = APIRouter(prefix="/students", tags=["students"])


@router.get("", response_model=list[StudentOut])
def list_students(db: Session = Depends(get_db), teacher: User = Depends(require_teacher)):
    return db.query(User).filter(User.role == Role.student).order_by(User.name).all()
