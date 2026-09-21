import { EntityMetadata } from './entity-metadata.interface';

export function isActiveEntity(metadata: EntityMetadata): boolean {
  return metadata.status === 'ACTIVE';
}

export function isDeletedEntity(metadata: EntityMetadata): boolean {
  return metadata.status === 'SOFT_DELETED';
}