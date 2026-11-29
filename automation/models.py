from __future__ import annotations

from dataclasses import dataclass
from fnmatch import fnmatchcase
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from automation.utils import normalize_path


class LanguageTarget(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    language: str = Field(min_length=1)
    path_prefix: str = Field(min_length=1)
    path_glob: str = Field(min_length=1)

    @field_validator("path_prefix", "path_glob")
    @classmethod
    def normalize_path_field(cls, value: str) -> str:
        return normalize_path(value)

    def matches(self, file_path: str) -> bool:
        normalized = normalize_path(file_path)
        return normalized.startswith(f"{self.path_prefix}/") and fnmatchcase(normalized, self.path_glob)


class TargetsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    targets: tuple[LanguageTarget, ...]

    @model_validator(mode="after")
    def validate_uniqueness(self) -> Self:
        languages = [target.language for target in self.targets]
        prefixes = [target.path_prefix for target in self.targets]
        if len(languages) != len(set(languages)):
            raise ValueError("Duplicate languages detected in targets configuration.")
        if len(prefixes) != len(set(prefixes)):
            raise ValueError("Duplicate path prefixes detected in targets configuration.")
        return self


class SolutionActionLabel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    name: str = Field(min_length=1)
    label: str = Field(min_length=1)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        return value.strip().lower()


class SolutionActionLabelsConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    actions: tuple[SolutionActionLabel, ...]

    @model_validator(mode="after")
    def validate_uniqueness(self) -> Self:
        names = [action.name for action in self.actions]
        if len(names) != len(set(names)):
            raise ValueError("Duplicate action names detected in solution action labels.")
        return self


@dataclass(frozen=True)
class SolutionCommit:
    file_path: str
    language: str
    approach: str
    slug: str
