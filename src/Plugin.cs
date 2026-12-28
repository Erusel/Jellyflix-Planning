using System;
using Jellyflix.Planning.Configuration;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Common.Plugins;
using MediaBrowser.Model.Serialization;

namespace Jellyflix.Planning;

/// <summary>
/// Jellyflix Planning : Planning des séances entre amis.
/// Ses scripts (dossier Web) sont chargés dans le client web par Jellyflix Core.
/// </summary>
public sealed class Plugin : BasePlugin<PluginConfiguration>
{
    public Plugin(IApplicationPaths applicationPaths, IXmlSerializer xmlSerializer)
        : base(applicationPaths, xmlSerializer)
    {
    }

    public override string Name => "Jellyflix Planning";

    public override Guid Id => Guid.Parse("36d91797-fa03-4d8e-acfe-51ae114a6694");

    public override string Description => "Séances répétables (séries, films, listes), calendrier, bloc « Au programme » sur l'accueil, rappels, bouton Lancer et export .ics. Le planning est enregistré sur le serveur par le plugin. Nécessite Jellyflix Core.";

    /// <summary>Ordre de chargement dans le bundle Jellyflix (Core = 0, Animations = 90).</summary>
    public int JellyflixOrder => 70;
}
