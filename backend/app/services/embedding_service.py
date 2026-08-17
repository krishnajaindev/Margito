"""
Lightweight embedding service using scikit-learn HashingVectorizer.

Produces fixed 384-dim L2-normalized vectors compatible with pgvector cosine search.
No ML models to download — works instantly with zero cold start.
Falls back to None (triggering keyword-based logic in callers) on unexpected errors.
"""
from typing import Optional, List

_vectorizer = None


def _get_vectorizer():
    global _vectorizer
    if _vectorizer is not None:
        return _vectorizer
    try:
        from sklearn.feature_extraction.text import HashingVectorizer
        from sklearn.preprocessing import normalize
        _vectorizer = HashingVectorizer(
            n_features=384,
            alternate_sign=False,
            norm="l2",
            ngram_range=(1, 2),
            analyzer="word",
        )
        # Warm up with a dummy fit so feature names are stable
        _vectorizer.transform([""])
        return _vectorizer
    except Exception:
        _vectorizer = None
        return None


def get_embedding(text: str) -> Optional[List[float]]:
    vec = _get_vectorizer()
    if vec is None:
        return None
    try:
        emb = vec.transform([text])
        return emb.toarray()[0].tolist()
    except Exception:
        return None


def get_embeddings(texts: List[str]) -> Optional[List[List[float]]]:
    vec = _get_vectorizer()
    if vec is None:
        return None
    try:
        embs = vec.transform(texts)
        return [row.tolist() for row in embs.toarray()]
    except Exception:
        return None
