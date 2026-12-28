export interface Config {
  temporal?: {
    /**
     * What software templates may do with Temporal.
     */
    scaffolder?: {
      /**
       * The workflows that templates may use. A workflow that no rule matches
       * is refused, so without rules templates can use none.
       *
       * In every value, `*` stands for any text, also none.
       * @visibility backend
       */
      allow?: Array<{
        /**
         * The namespace, such as `default`.
         * @visibility backend
         */
        namespace: string;

        /**
         * The task queue. Defaults to any.
         * @visibility backend
         */
        taskQueue?: string;

        /**
         * The workflow type. Defaults to any.
         * @visibility backend
         */
        workflowType?: string;
      }>;

      /**
       * The most data a step may send to a workflow, in bytes of JSON.
       * Defaults to 262144 (256 KiB).
       * @visibility backend
       */
      maxInputBytes?: number;

      /**
       * Also record who started a workflow, and from which template, in the
       * search attributes `BackstageInitiatedBy` and `BackstageTemplate`. Add
       * them to every namespace first, as Temporal refuses workflows with
       * search attributes it doesn't know. Defaults to false.
       * @visibility backend
       */
      auditSearchAttributes?: boolean;
    };
  };
}
