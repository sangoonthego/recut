export { registerControlVideoRoutes } from './adapters/inbound/http/routes';
export { PostgresControlVideo } from './adapters/outbound/persistence/postgres-control-video';
export { VideoExecution } from './application/execution';
export type { RemoteVideoExecution, VerifyRetrievedVideo, VideoExecutionAdapters, VideoPreparation, VideoRemoteProvider } from './application/ports';
export { VideoCommandError } from './domain/model';
export type { Attempt, ExecutionEvidence, ExecutionOutcome, VerifiedVideo } from './domain/model';
