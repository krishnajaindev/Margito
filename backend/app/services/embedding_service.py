"""
Light wrapper around sentence-transformers. If the package/model is unavailable, functions return None so callers can fall back.
"""
from typing import Optional, List

_model = None


def load_model(name: str = 'all-MiniLM-L6-v2') -> Optional[object]:
    global _model
    if _model is not None:
        return _model
    try:
        from sentence_transformers import SentenceTransformer
        _model = SentenceTransformer(name)
        return _model
    except Exception:
        # model/library not available
        _model = None
        return None


def get_embedding(text: str) -> Optional[List[float]]:
    model = load_model()
    if model is None:
        return None
    emb = model.encode([text], show_progress_bar=False)
    # return first embedding as list[float]
    return emb[0].tolist()


def get_embeddings(texts: List[str]) -> Optional[List[List[float]]]:
    model = load_model()
    if model is None:
        return None
    embs = model.encode(texts, show_progress_bar=False)
    return [e.tolist() for e in embs]
