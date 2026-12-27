from .db import Base, SessionLocal, engine
from .service import recheck_saved

if __name__ == "__main__":
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        print(recheck_saved(db))
