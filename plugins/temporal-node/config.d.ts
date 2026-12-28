export interface Config {
  /**
   * Self-hosted Temporal clusters that backend plugins may use.
   */
  temporal?: {
    /**
     * The name of the connection for namespaces that no connection lists. It
     * only gets them if it has no `namespaces` itself. Defaults to the
     * connection, if there is only one.
     * @visibility backend
     */
    defaultConnection?: string;

    /**
     * One entry per Temporal cluster.
     * @visibility backend
     */
    connections?: Array<{
      /**
       * A name for the cluster, for `defaultConnection` and error messages.
       * @visibility backend
       */
      name: string;

      /**
       * The host and port of the cluster's frontend service, such as
       * `localhost:7233`.
       * @visibility backend
       */
      address: string;

      /**
       * The namespaces to use this connection for. Only the default connection
       * can leave this out, which allows every namespace on it.
       * @visibility backend
       */
      namespaces?: string[];

      /**
       * The address of the cluster's Temporal UI, for links to workflows.
       * @visibility backend
       */
      uiBaseUrl?: string;

      /**
       * Connect with TLS. Leave it out for a plaintext connection, or use `{}`
       * for TLS with the system's certificate authorities.
       */
      tls?: {
        /**
         * The certificate authority of the server's certificate, as PEM.
         * @visibility backend
         */
        ca?: string;

        /**
         * The client certificate for mTLS, as PEM. Needs `key`.
         * @visibility backend
         */
        cert?: string;

        /**
         * The client certificate's private key, as PEM. Needs `cert`.
         * @visibility secret
         */
        key?: string;

        /**
         * The name to expect in the server's certificate, if it is not the
         * host in `address`.
         * @visibility backend
         */
        serverName?: string;
      };
    }>;
  };
}
