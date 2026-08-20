"""
Skill Knowledge Graph — prerequisite, related, cluster, and importance relationships.

Loaded once from the taxonomy JSON + curated edge lists. All lookups are O(1) via
pre-built indexes. No external graph library needed.

Research-grade design:
  - Skills are nodes, relationships are typed weighted edges.
  - Importance scores derived from industry demand frequency.
  - Cluster assignments for coarse-grained category matching.
  - Prerequisite chains for career trajectory analysis.
"""
import json
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

DATA_DIR = Path(__file__).resolve().parents[1] / "data"

_graph: Optional["SkillGraph"] = None


class SkillGraph:
    """In-memory skill knowledge graph with precomputed indexes."""

    def __init__(self):
        self.nodes: Set[str] = set()
        self.categories: Dict[str, str] = {}          # skill -> category_name
        self.cluster_sizes: Dict[str, int] = {}        # category_name -> count
        self.aliases: Dict[str, str] = {}
        self.edges: Dict[str, List[Tuple[str, str, float]]] = {}  # src -> [(dst, edge_type, weight)]
        self.importance: Dict[str, float] = {}         # skill -> 0..1 importance score
        self._category_index: Dict[str, Set[str]] = {} # category -> {skills}
        self._reverse_edges: Dict[str, List[Tuple[str, str, float]]] = {}

    def normalize(self, skill: str) -> str:
        s = skill.strip().lower()
        return self.aliases.get(s, s)

    def category(self, skill: str) -> Optional[str]:
        return self.categories.get(skill.lower())

    def same_cluster(self, skill_a: str, skill_b: str) -> bool:
        cat_a = self.category(skill_a)
        cat_b = self.category(skill_b)
        return cat_a is not None and cat_a == cat_b

    def cluster_skills(self, skill: str) -> Set[str]:
        cat = self.category(skill)
        if cat is None:
            return set()
        return self._category_index.get(cat, set())

    def related_skills(self, skill: str, max_hops: int = 2) -> List[Tuple[str, float]]:
        visited = set()
        result = []
        frontier = [(skill, 1.0)]
        for _ in range(max_hops):
            next_frontier = []
            for node, acc_weight in frontier:
                if node in visited:
                    continue
                visited.add(node)
                for dst, edge_type, w in self.edges.get(node, []):
                    if dst not in visited:
                        next_frontier.append((dst, acc_weight * w))
                        result.append((dst, acc_weight * w))
            frontier = next_frontier
        result.sort(key=lambda x: -x[1])
        return result

    def skill_importance(self, skill: str) -> float:
        return self.importance.get(skill.lower(), 0.3)

    def prerequisite_chain(self, skill: str) -> List[str]:
        chain = []
        visited = set()
        current = skill
        while current and current not in visited:
            visited.add(current)
            chain.append(current)
            prereqs = [dst for dst, etype, _ in self.edges.get(current, []) if etype == "prerequisite"]
            current = prereqs[0] if prereqs else None
        return chain


def _build_graph() -> SkillGraph:
    g = SkillGraph()

    path = DATA_DIR / "skill_taxonomy.json"
    with open(path, "r", encoding="utf-8") as f:
        tax = json.load(f)

    for cat in tax.get("categories", []):
        name = cat["name"]
        skills = cat.get("skills", [])
        g.cluster_sizes[name] = len(skills)
        g._category_index[name] = set()
        for skill in skills:
            sl = skill.lower()
            g.nodes.add(sl)
            g.categories[sl] = name
            g._category_index[name].add(sl)
            g.edges.setdefault(sl, [])
            g._reverse_edges.setdefault(sl, [])

    for alias, canonical in tax.get("aliases", {}).items():
        g.aliases[alias.lower()] = canonical.lower()

    _add_related_edges(g)
    _add_prerequisite_edges(g)
    _compute_importance(g)

    return g


def _add_related_edges(g: SkillGraph):
    related_pairs = [
        ("python", "r", 0.7), ("python", "java", 0.6), ("python", "go", 0.5),
        ("javascript", "typescript", 0.95), ("javascript", "python", 0.4),
        ("react", "vue.js", 0.7), ("react", "angular", 0.7), ("react", "next.js", 0.85),
        ("react", "react native", 0.8), ("react", "svelte", 0.5),
        ("node.js", "express", 0.9), ("node.js", "deno", 0.6), ("node.js", "nest.js", 0.7),
        ("django", "flask", 0.8), ("django", "fastapi", 0.6), ("flask", "fastapi", 0.7),
        ("fastapi", "express", 0.5), ("fastapi", "nest.js", 0.5),
        ("sql", "postgresql", 0.8), ("sql", "mysql", 0.8), ("sql", "mongodb", 0.4),
        ("postgresql", "mysql", 0.7), ("mongodb", "postgresql", 0.3),
        ("docker", "kubernetes", 0.8), ("docker", "podman", 0.7),
        ("aws", "azure", 0.7), ("aws", "gcp", 0.7), ("azure", "gcp", 0.7),
        ("aws lambda", "aws", 0.9), ("cloudformation", "aws", 0.8),
        ("terraform", "ansible", 0.6), ("terraform", "pulumi", 0.7),
        ("terraform", "cloudformation", 0.7), ("terraform", "kubernetes", 0.5),
        ("kubernetes", "helm", 0.8), ("kubernetes", "argocd", 0.7),
        ("jenkins", "github actions", 0.7), ("jenkins", "gitlab ci", 0.7),
        ("github actions", "gitlab ci", 0.7),
        ("prometheus", "grafana", 0.8), ("datadog", "prometheus", 0.6),
        ("pytorch", "tensorflow", 0.8), ("pytorch", "keras", 0.7),
        ("tensorflow", "keras", 0.9), ("scikit-learn", "pytorch", 0.5),
        ("machine learning", "deep learning", 0.7), ("machine learning", "scikit-learn", 0.7),
        ("deep learning", "computer vision", 0.7), ("deep learning", "nlp", 0.7),
        ("nlp", "llm", 0.7), ("nlp", "prompt engineering", 0.5),
        ("llm", "rag", 0.8), ("llm", "langchain", 0.8), ("rag", "vector databases", 0.9),
        ("vector databases", "pgvector", 0.7),
        ("pandas", "numpy", 0.8), ("pandas", "polars", 0.7),
        ("matplotlib", "seaborn", 0.8), ("matplotlib", "plotly", 0.6),
        ("tableau", "power bi", 0.8), ("tableau", "looker", 0.7),
        ("excel", "google sheets", 0.8), ("excel", "sql", 0.5),
        ("statistics", "probability", 0.8), ("statistics", "machine learning", 0.6),
        ("linear algebra", "machine learning", 0.6),
        ("figma", "sketch", 0.6), ("figma", "adobe xd", 0.6),
        ("ux research", "user interviews", 0.7), ("ux research", "usability testing", 0.8),
        ("product management", "agile", 0.6), ("agile", "scrum", 0.9),
        ("scrum", "kanban", 0.8), ("jira", "confluence", 0.8),
        ("seo", "sem", 0.7), ("google ads", "facebook ads", 0.7),
        ("content marketing", "copywriting", 0.7),
        ("cybersecurity", "penetration testing", 0.6), ("owasp", "penetration testing", 0.7),
        ("cryptography", "blockchain", 0.6),
        ("swift", "swiftui", 0.9), ("kotlin", "java", 0.8),
        ("c", "c++", 0.8), ("c++", "rust", 0.6), ("c++", "go", 0.5),
        ("git", "github actions", 0.6), ("git", "gitlab ci", 0.5),
        ("linux", "bash", 0.7), ("linux", "docker", 0.5),
        ("redis", "memcached", 0.6), ("kafka", "rabbitmq", 0.6),
        ("microservices", "docker", 0.6), ("microservices", "kubernetes", 0.7),
        ("serverless", "aws lambda", 0.8), ("rest api", "graphql", 0.6),
        ("graphql", "apollo", 0.7),
        ("airflow", "dbt", 0.5), ("spark", "hadoop", 0.6),
        ("bigquery", "snowflake", 0.7), ("snowflake", "redshift", 0.7),
        ("data governance", "data quality", 0.7),
        ("a/b testing", "product analytics", 0.7),
        ("financial modeling", "valuation", 0.8), ("excel", "financial modeling", 0.5),
    ]

    for src, dst, weight in related_pairs:
        sl = src.lower()
        dl = dst.lower()
        if sl in g.nodes or sl in g.aliases:
            sl = g.aliases.get(sl, sl)
        if dl in g.nodes or dl in g.aliases:
            dl = g.aliases.get(dl, dl)
        if sl in g.nodes and dl in g.nodes:
            g.edges[sl].append((dl, "related", weight))
            g.edges[dl].append((sl, "related", weight))
            g._reverse_edges[dl].append((sl, "related", weight))
            g._reverse_edges[sl].append((dl, "related", weight))


def _add_prerequisite_edges(g: SkillGraph):
    prereqs = [
        ("react", "javascript", 0.9),
        ("vue.js", "javascript", 0.9),
        ("angular", "typescript", 0.8),
        ("next.js", "react", 0.9),
        ("svelte", "javascript", 0.8),
        ("node.js", "javascript", 0.9),
        ("express", "node.js", 0.9),
        ("nest.js", "typescript", 0.8),
        ("django", "python", 0.9),
        ("flask", "python", 0.9),
        ("fastapi", "python", 0.9),
        ("pandas", "python", 0.9),
        ("numpy", "python", 0.8),
        ("scikit-learn", "python", 0.9),
        ("scikit-learn", "pandas", 0.6),
        ("pytorch", "python", 0.9),
        ("pytorch", "linear algebra", 0.5),
        ("tensorflow", "python", 0.9),
        ("keras", "tensorflow", 0.8),
        ("machine learning", "statistics", 0.7),
        ("machine learning", "linear algebra", 0.6),
        ("deep learning", "machine learning", 0.9),
        ("computer vision", "deep learning", 0.8),
        ("nlp", "deep learning", 0.7),
        ("llm", "nlp", 0.7),
        ("rag", "llm", 0.8),
        ("rag", "vector databases", 0.7),
        ("langchain", "llm", 0.8),
        ("prompt engineering", "llm", 0.6),
        ("kubernetes", "docker", 0.8),
        ("helm", "kubernetes", 0.8),
        ("argocd", "kubernetes", 0.7),
        ("terraform", "aws", 0.5),
        ("cloudformation", "aws", 0.8),
        ("aws lambda", "aws", 0.8),
        ("prometheus", "linux", 0.5),
        ("grafana", "prometheus", 0.7),
        ("elk stack", "linux", 0.5),
        ("nginx", "linux", 0.6),
        ("c++", "c", 0.8),
        ("rust", "c++", 0.4),
        ("go", "c", 0.3),
        ("swiftui", "swift", 0.9),
        ("react native", "react", 0.8),
        ("flutter", "dart", 0.9),
        ("android development", "kotlin", 0.8),
        ("android development", "java", 0.7),
        ("ios development", "swift", 0.9),
        ("unity", "c#", 0.8),
        ("unreal engine", "c++", 0.8),
        ("web3", "blockchain", 0.8),
        ("smart contracts", "blockchain", 0.9),
        ("smart contracts", "solidity", 0.9),
        ("penetration testing", "linux", 0.5),
        ("ethical hacking", "penetration testing", 0.8),
        ("owasp", "web development", 0.4),
        ("devsecops", "devops", 0.7),
        ("devsecops", "owasp", 0.5),
        ("tableau", "sql", 0.5),
        ("power bi", "sql", 0.5),
        ("data visualization", "statistics", 0.4),
        ("product analytics", "sql", 0.5),
        ("a/b testing", "statistics", 0.5),
        ("financial modeling", "excel", 0.6),
        ("financial modeling", "statistics", 0.4),
        ("valuation", "financial modeling", 0.8),
        ("airflow", "python", 0.7),
        ("dbt", "sql", 0.8),
        ("spark", "python", 0.6),
        ("mlflow", "python", 0.6),
        ("mlflow", "machine learning", 0.7),
        ("kubeflow", "kubernetes", 0.7),
        ("kubeflow", "mlflow", 0.5),
        ("feature engineering", "machine learning", 0.8),
        ("model evaluation", "machine learning", 0.8),
        ("recommendation systems", "machine learning", 0.8),
        ("time series analysis", "statistics", 0.7),
        ("regression", "statistics", 0.7),
        ("data mining", "machine learning", 0.6),
        ("optimization", "linear algebra", 0.6),
        ("bigquery", "sql", 0.7),
        ("snowflake", "sql", 0.7),
        ("redshift", "sql", 0.7),
    ]

    for src, dst, weight in prereqs:
        sl = g.aliases.get(src.lower(), src.lower())
        dl = g.aliases.get(dst.lower(), dst.lower())
        if sl in g.nodes and dl in g.nodes:
            g.edges[sl].append((dl, "prerequisite", weight))
            g._reverse_edges[dl].append((sl, "prerequisite", weight))


def _compute_importance(g: SkillGraph):
    demand_base = {
        "python": 1.0, "javascript": 0.95, "typescript": 0.85, "sql": 0.9,
        "react": 0.85, "node.js": 0.75, "java": 0.8, "c++": 0.65,
        "aws": 0.85, "docker": 0.8, "kubernetes": 0.7, "git": 0.85,
        "linux": 0.7, "html": 0.7, "css": 0.7, "django": 0.6,
        "fastapi": 0.6, "flask": 0.55, "postgresql": 0.6, "mongodb": 0.5,
        "next.js": 0.65, "vue.js": 0.5, "angular": 0.5, "svelte": 0.35,
        "terraform": 0.6, "ansible": 0.45, "jenkins": 0.45,
        "github actions": 0.55, "pytorch": 0.65, "tensorflow": 0.6,
        "scikit-learn": 0.55, "pandas": 0.6, "numpy": 0.55,
        "machine learning": 0.7, "deep learning": 0.55, "nlp": 0.5,
        "llm": 0.7, "rag": 0.55, "vector databases": 0.45,
        "langchain": 0.45, "prompt engineering": 0.4,
        "figma": 0.5, "graphql": 0.45, "redis": 0.45, "kafka": 0.4,
        "agile": 0.5, "scrum": 0.45, "jira": 0.45,
        "seo": 0.45, "google ads": 0.4, "excel": 0.65,
        "tableau": 0.4, "power bi": 0.4,
        "statistics": 0.55, "probability": 0.4, "linear algebra": 0.4,
        "cybersecurity": 0.5, "owasp": 0.4, "penetration testing": 0.35,
        "blockchain": 0.35, "solidity": 0.25,
        "swift": 0.45, "kotlin": 0.4, "flutter": 0.4, "react native": 0.4,
        "c#": 0.5, "go": 0.5, "rust": 0.35, "ruby": 0.35, "php": 0.4,
        "microservices": 0.5, "ci/cd": 0.55, "serverless": 0.4,
        "prometheus": 0.35, "grafana": 0.35, "datadog": 0.3,
        "airflow": 0.4, "dbt": 0.3, "spark": 0.35, "hadoop": 0.25,
        "bigquery": 0.35, "snowflake": 0.3, "mlflow": 0.3,
        "a/b testing": 0.4, "product analytics": 0.4, "product management": 0.5,
        "data visualization": 0.4, "data science": 0.5,
        "computer vision": 0.45, "reinforcement learning": 0.3,
        "keras": 0.4, "matplotlib": 0.35, "seaborn": 0.25, "plotly": 0.25,
        "openai": 0.5, "copilot": 0.4,
    }

    for skill in g.nodes:
        base = demand_base.get(skill, 0.3)
        related_count = len([e for e in g.edges.get(skill, []) if e[1] == "related"])
        prereq_count = len([e for e in g._reverse_edges.get(skill, []) if e[1] == "prerequisite"])
        cluster_size = g.cluster_sizes.get(g.categories.get(skill, ""), 1)

        connectivity = min(1.0, (related_count * 0.08 + prereq_count * 0.12))
        centrality = 1.0 - (cluster_size / 50.0)

        g.importance[skill] = min(1.0, base * 0.6 + connectivity * 0.25 + centrality * 0.15)


def get_graph() -> SkillGraph:
    global _graph
    if _graph is None:
        _graph = _build_graph()
    return _graph
